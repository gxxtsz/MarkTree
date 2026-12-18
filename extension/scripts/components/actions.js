import { isFolder, nameOf, editable, writable, selectionStats, snapshot, walk, webpage, check } from '../core/model.js';
import { $, el, menu, modal, field, safely, toast } from './ui.js';

export function setupActions(s,view,nav,{send,switchRoot,locate,select,expandAll}) {
  const selected = () => s.model.top(s.selected);
  const destination = () => {
    const node = s.selected.has(s.focus) && s.model.get(s.focus);
    return !node ? s.root : isFolder(node) ? node : s.model.get(node.parentId);
  };

  async function undo(undoId) {
    await send({type:'undo',undoId});
    toast('已撤销上一步操作');
  }

  async function commit(req) {
    const result = await send(req);
    if (result.existing) {
      toast('该目录已经收藏此网页','定位',() => locate(result.existing));
      return;
    }
    const message = {save:'已收藏当前网页',create:'已创建',edit:'已保存修改',move:'已移动',delete:'已删除',copy:'已复制',paste:'已粘贴'};
    if (req.type === 'delete') select(null);
    if (result.ids?.length) {
      const ids = result.ids.filter(id => view.indices.has(id));
      if (ids.length) {
        select(ids[0]);
        s.selected = new Set(ids);
        view.selection();
      }
    }
    if (result.undoId) toast(message[req.type],'撤销',()=>undo(result.undoId));
  }

  async function edit(target,folder,original) {
    const [titleGroup,title] = field('名称',original?.title ?? '');
    title.placeholder = folder ? '文件夹名称':'书签名称';
    const [urlGroup,url] = field('网址',original?.url ?? '');
    url.placeholder = 'https://';
    const inputs = folder ? [titleGroup] : [titleGroup,urlGroup];
    if (!original) inputs.unshift(el('p','context','保存到 '+s.model.name(target)));
    const old = original ? {title:original.title,...(folder ? {}:{url:original.url})} : null;
    const ok = await modal((original ? '编辑':'新建')+(folder ? '文件夹':'书签'),inputs,original ? '保存':'创建',false,() => {
      if (folder && !title.value.trim()) return '请输入文件夹名称';
      if (!folder && !webpage(url.value.trim())) return '请输入完整的 HTTP 或 HTTPS 网址';
    });
    if (!ok) return;
    const data = {title:title.value.trim()};
    if (!folder) data.url = webpage(url.value.trim());
    if (old && old.title === data.title && old.url === data.url) return;
    await commit(original ? {type:'edit',ids:[original.id],original:old,data} :
      {type:'create',parentId:target.id,data});
  }

  async function save(target) {
    check(writable(target),'请在可写入的文件夹中收藏');
    const [tab] = await chrome.tabs.query({active:true,windowId:s.windowId});
    // 新标签在提交导航前只有 pendingUrl，避免把上一页的标题配给新地址。
    const url = webpage(tab?.pendingUrl || tab?.url);
    check(url,'请先在此窗口打开一个 HTTP 或 HTTPS 网页');
    const title = tab.pendingUrl && tab.pendingUrl !== tab.url ? url : (tab.title || url);
    await commit({type:'save',parentId:target.id,data:{url,title}});
  }
  async function open(node,mode = s.settings.open) {
    const url = webpage(node.url);
    check(url,'为避免执行不安全链接，仅直接打开 HTTP 或 HTTPS 网页');
    const windowId = s.windowId;
    if (mode === 'reuse') {
      const found = (await chrome.tabs.query({windowId})).find(tab => (tab.pendingUrl || tab.url) === url);
      if (found) return chrome.tabs.update(found.id,{active:true});
    }
    if (mode === 'current') {
      const [active] = await chrome.tabs.query({windowId,active:true});
      return chrome.tabs.update(active.id,{url});
    }
    return chrome.tabs.create({windowId,url,active:mode !== 'background'});
  }
  async function openMany(nodes) {
    const links = [];
    for (const n of nodes) walk(n,item => { if (webpage(item.url)) links.push(item); });
    check(links.length,'没有可打开的网页');
    if (links.length >= 10 && !await modal('打开全部书签',[el('p','','将在后台打开 '+links.length+' 个标签页。')],'全部打开')) return;
    for (const item of links) await open(item,'background');
  }
  async function remove(nodes) {
    if (!nodes.length) return;
    check(nodes.every(editable),'选区中包含系统目录或只读书签');
    const {links,folders} = selectionStats(nodes);
    const confirmed = nodes.map(snapshot);
    if (nodes.length > 1 || nodes.some(n => n.children?.length)) {
      const desc = '将从 Chrome 删除 '+links+' 个书签和 '+folders+' 个文件夹。';
      const prompt = nodes.length > 1 ? '删除所选内容？':'删除“'+nameOf(nodes[0])+'”？';
      if (!await modal(prompt,[el('p','',desc),el('small','','本次浏览器会话内可通过 Ctrl+Z 撤销。')],'删除',true)) return;
    }
    await commit({type:'delete',ids:nodes.map(n=>n.id),confirmed});
  }
  async function clip(nodes,cut) {
    if (!nodes.length) return;
    await send({type:'clip',ids:nodes.map(n=>n.id),cut});
    toast((cut ? '已剪切 ':'已复制 ')+nodes.length+' 项，选择目标目录后粘贴');
  }
  const paste = target => commit({type:'paste',parentId:target.id});

  function context(anchor,node) {
    const rootMenu = !node;
    const nodes = rootMenu ? [s.root] : selected();
    const one = nodes.length === 1;
    const folder = rootMenu || isFolder(node);
    const target = rootMenu ? s.root : folder ? node : s.model.get(node.parentId);
    const allow = writable(target);
    const modifiable = nodes.every(editable);
    const items = [];
    if (!rootMenu && one && !folder) {
      items.push(['launch','在新标签页打开',()=>open(node,'new')],
        ['link','复制网址',async () => { await navigator.clipboard.writeText(node.url); toast('已复制网址'); }]);
    }
    if (!one || folder) items.push(['launch','打开全部书签',()=>openMany(nodes)]);
    if (!rootMenu && one && s.query) items.push(['locate','定位到原始目录',()=>locate(node.id)]);
    if (one && folder) {
      if (!rootMenu) items.push(['open','以此为根目录',()=>switchRoot(node.id)]);
      if (target.id !== s.model.bar.id) {
        const fixed = nav.pinned(target.id);
        items.push([fixed ? 'unpin':'pin',fixed ? '取消固定':'固定到顶部',()=>nav.pin(target.id,!fixed)]);
      }
    }
    if (one && allow) {
      items.push('-',['starPlus','收藏当前网页',()=>save(target),'Alt+Enter'],
        ['bookmark','新建书签',()=>edit(target,false)],
        ['folderPlus','新建文件夹',()=>edit(target,true)]);
    }
    items.push('-');
    if (!rootMenu && one && modifiable) items.push(['edit',folder ? '重命名':'编辑书签',()=>edit(target,folder,node),'F2']);
    if (!rootMenu) {
      items.push(['cut','剪切',()=>clip(nodes,true),'Ctrl+X',!modifiable],
        ['copy','复制',()=>clip(nodes,false),'Ctrl+C',nodes.some(n=>n.folderType)]);
    }
    if (one && allow) items.push(['paste','粘贴',()=>paste(target),'Ctrl+V',!s.clip]);
    if (rootMenu) {
      items.push('-',['expand','全部展开',()=>expandAll(true)],['collapse','全部折叠',()=>expandAll(false)]);
    } else {
      items.push('-',['trash',one ? '删除':'删除所选项目',()=>remove(nodes),'Delete',!modifiable]);
    }
    menu(anchor,items);
  }
  async function settings() {
    const [themeGroup,theme] = field('外观',s.settings.theme,[['system','跟随系统'],['light','浅色'],['dark','深色']]);
    const [openGroup,mode] = field('单击书签时',s.settings.open,[['reuse','优先切换到当前窗口中已打开的网页'],['new','始终在新标签页打开'],['current','在当前标签页打开']]);
    const note = el('p','context','书签直接保存在 Chrome。撤销记录仅在当前浏览器会话内保留，最多 50 步。');
    if (await modal('设置',[themeGroup,openGroup,note],'保存')) {
      await chrome.storage.local.set({settings:{theme:theme.value,open:mode.value}});
    }
  }

  $('#settings').onclick = safely(settings);
  $('#star').onclick = safely(()=>save(s.root));
  $('#folder').onclick = safely(()=>edit(s.root,true));
  $('#more').onclick = e => context(e.currentTarget);
  $('#undo').onclick = safely(()=>undo());
  return {open,save,context,undo,commit,
    addHere:()=>save(destination()),
    deleteSelected:()=>remove(selected()),
    copySelected:cut=>clip(selected(),cut),
    pasteHere:()=>paste(destination()),
    editSelected:() => {
      const [node] = selected();
      if (s.selected.size === 1 && editable(node)) return edit(null,isFolder(node),node);
    }
  };
}
