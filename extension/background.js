import { Model, isFolder, editable, check, snapshot, webpage } from './scripts/core/model.js';
import { Transaction, remap } from './scripts/core/transaction.js';

chrome.sidePanel.setPanelBehavior({openPanelOnActionClick: true});

const {bookmarks, storage:{local,session}} = chrome;
const readTree = async () => new Model((await bookmarks.getTree())[0]);
const readPins = async () => (await local.get({pins:[]})).pins;
let queue = Promise.resolve();

// 同一浏览器的所有窗口共用一条写入队列，操作之间重新获取真实状态。
function enqueue(work) {
  const job = queue.then(work);
  queue = job.catch(() => {});
  return job;
}

async function reconcile(model,pins,mapping = new Map(),restored = []) {
  const get = id => mapping.get(id) ?? id;
  const valid = pins.map(get).filter(id => isFolder(model.get(id)));
  for (const {id,index} of restored) if (!valid.includes(get(id))) valid.splice(index,0,get(id));
  const update = {};
  if (valid.join(',') !== pins.join(',')) update.pins = valid;
  const keys = Array.from(mapping.keys(), id => 'view.' + id);
  const prefs = await local.get(['active',...keys]);
  if (prefs.active && !isFolder(model.get(prefs.active))) update.active = model.bar.id;
  if (mapping.size) {
    const views = await local.get(null);
    for (const [key,value] of Object.entries(views)) {
      if (!key.startsWith('view.')) continue;
      const id = key.slice(5);
      if (mapping.has(id) || value.expanded?.some(child => mapping.has(child))) {
        update['view.'+get(id)] = {...value,expanded:value.expanded.map(get)};
      }
    }
    if (keys.length) await local.remove(keys);
  }
  if (Object.keys(update).length) await local.set(update);
}

function normalize(req) {
  if (!req.data) return;
  const data = {title:req.data.title.trim()};
  if (req.data.url !== undefined) {
    data.url = webpage(req.data.url);
    check(data.url, '请输入有效的 HTTP 或 HTTPS 网址');
    data.title ||= data.url;
  } else check(data.title, '请输入文件夹名称');
  req.data = data;
}

function historyState(stack) {
  return {stack,undoTop:stack.at(-1)?.label ?? '',undoCount:stack.length};
}

async function operate(req) {
  const model = await readTree();
  const pins = await readPins();
  if (req.type === 'pin') {
    const node = model.require(req.id);
    check(isFolder(node),'只能固定文件夹');
    const next = pins.filter(id => id !== req.id);
    if (req.enabled) {
      const index = next.indexOf(req.before);
      next.splice(index < 0 ? next.length : index,0,req.id);
    }
    await local.set({pins:next});
    return {};
  }
  if (req.type === 'clip') {
    req.ids.forEach(id => model.require(id));
    const nodes = model.top(req.ids);
    check(nodes.length && nodes.every(n => !n.folderType && n.parentId && (!req.cut || editable(n))),'不能剪切或复制系统目录');
    const clipboard = req.cut ? {cut:true,ids:nodes.map(n => n.id)} : {cut:false,trees:nodes.map(snapshot)};
    await session.set({clipboard});
    return {};
  }
  const {stack,clipboard} = await session.get({stack:[],clipboard:null});
  let clearCut = false;
  if (req.type === 'paste') {
    check(clipboard,'请先复制或剪切书签');
    clearCut = clipboard.cut;
    req = {...req,...clipboard,type:clearCut ? 'move' : 'copy'};
  }
  const undo = req.type === 'undo';
  const record = stack.at(-1);
  const tx = new Transaction(model,bookmarks);
  let prepared;
  if (undo) {
    check(record,'没有可撤销的操作');
    check(!req.undoId || req.undoId === record.id,'另一个操作已完成，该提示已过期，请使用顶部撤销按钮');
    try { tx.validate(record); }
    catch {
      throw new Error('相关书签已被其他操作修改，已停止撤销。请检查后再试');
    }
  } else {
    normalize(req);
    prepared = tx.prepare(req);
  }
  // 先存快照，空间不足时不执行破坏性删除。
  if (req.type === 'delete') {
    await session.set({pendingDelete:req.confirmed});
  }
  let result = {};
  const originalStack = stack.slice();
  try {
    if (undo) {
      await tx.reverse(record.steps);
      stack.pop();
      if (tx.mapping.size) stack.forEach(r => remap(r,tx.mapping));
    } else {
      result = await tx.run(req,prepared);
      if (tx.steps.length) {
        const entry = tx.record(req.type,pins);
        stack.push(entry);
        result.undoId = entry.id;
      }
    }
    const changes = {...historyState(stack.slice(-50)),pendingDelete:null};
    if (clearCut) changes.clipboard = null;
    else if (clipboard?.cut && tx.mapping.size) {
      changes.clipboard = {...clipboard,ids:clipboard.ids.map(id => tx.mapping.get(id) ?? id)};
    }
    await session.set(changes);
  } catch (error) {
    const rollback = new Transaction(model,bookmarks);
    try {
      await rollback.reverse(tx.steps);
      if (rollback.mapping.size) {
        originalStack.forEach(r => remap(r,rollback.mapping));
        await reconcile(model,pins,rollback.mapping);
      }
      await session.set({...historyState(originalStack),pendingDelete:null});
    } catch {
      throw new Error('部分操作未能回滚，已刷新真实书签，请检查相关目录');
    }
    throw error;
  }
  if (tx.mapping.size || pins.some(id => !model.get(id))) {
    await reconcile(model,pins,tx.mapping,undo ? record.pins : []);
  }
  if (tx.mapping.size) {
    chrome.runtime.sendMessage({scope:'restored',mapping:[...tx.mapping]}).catch(() => {});
  }
  return result;
}

chrome.runtime.onMessage.addListener((req,sender,respond) => {
  if (sender.id !== chrome.runtime.id || req?.scope !== 'marktree') return;
  enqueue(() => operate(req)).then(
    value => respond({ok:true,value}),
    err => respond({ok:false,error:/quota/i.test(err.message) ? '本次操作超出会话存储空间，请减少选中数量' : err.message})
  );
  return true;
});

// 即使面板未打开，也要清理从原生管理器删除的固定目录。
let pruning = false;
function prune() {
  if (pruning) return;
  pruning = true;
  enqueue(async () => {
    pruning = false;
    await reconcile(await readTree(),await readPins());
  });
}
chrome.bookmarks.onRemoved.addListener((id,info) => {
  if (!info.node?.url) prune();
});
chrome.runtime.onStartup.addListener(prune);
