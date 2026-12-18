import { Model, isFolder, writable, walk } from './core/model.js';
import { $, setupIcons, safely, report, dismiss } from './components/ui.js';
import { bookmarksNav } from './components/pins.js';
import { setupActions } from './components/actions.js';
import { TreeView } from './tree/view.js';
import { bindDrag } from './tree/drag.js';

const s = {
  pins:[],settings:{theme:'system',open:'reuse'},selected:new Set(),expanded:new Set(),
  query:'',folded:new Set(),anchor:null,focus:null,clip:null
};
const {local,session} = chrome.storage;
const view = new TreeView(s);
const tree = view.element;
const input = $('#query');
const nav = bookmarksNav(s,switchRoot,send);
const actions = setupActions(s,view,nav,{send,switchRoot,locate,select,expandAll});
let scrollTimer, frame, importing = false, rootTicket = 0, loading = false, dirty = false;

function saveView() {
  clearTimeout(scrollTimer);
  if (!s.root || !s.model.get(s.root.id)) return;
  const y = s.query ? s.savedY : tree.scrollTop;
  const value = {expanded:[...s.expanded],scroll:y};
  return local.set({['view.'+s.root.id]:value});
}
function refresh(scroll) {
  cancelAnimationFrame(frame);
  frame = null;
  if (!s.root) return;
  if (!isFolder(s.model.get(s.root.id))) {
    safely(switchRoot)(s.model.bar.id);
    return;
  }
  s.root = s.model.require(s.root.id);
  nav.render();
  $('#star').disabled = $('#folder').disabled = !writable(s.root);
  view.update(scroll);
}
function schedule() {
  if (!frame && !importing) frame = requestAnimationFrame(()=>refresh());
}
async function reload() {
  if (loading) { dirty = true; return; }
  loading = true;
  try {
    do {
      dirty = false;
      s.model = new Model((await chrome.bookmarks.getTree())[0]);
    } while (dirty);
    refresh();
  } finally { loading = false; }
}

async function send(data) {
  const response = await chrome.runtime.sendMessage({...data,scope:'marktree'});
  if (!response?.ok) {
    await reload();
    throw new Error(response?.error || '后台暂时不可用，请重新打开侧边栏');
  }
  if (response.value.ids?.some(id => !s.model.get(id))) await reload();
  if (frame) refresh();
  return response.value;
}

function setQuery(text) {
  const key = text.trim();
  if (!s.query && key) s.savedY = tree.scrollTop;
  const position = key ? 0 : s.savedY;
  s.query = key;
  s.folded.clear();
  s.selected.clear();
  s.anchor = null;
  s.focus = null;
  $('#clear').hidden = !text;
  refresh(position);
}

async function switchRoot(id,initial = false) {
  const ticket = ++rootTicket;
  if (!initial) await saveView();
  const key = 'view.'+id;
  const config = (await local.get(key))[key];
  if (ticket !== rootTicket) return;
  s.root = isFolder(s.model.get(id)) ? s.model.get(id) : s.model.bar;
  s.expanded = new Set((config?.expanded || []).filter(n => isFolder(s.model.get(n))));
  s.folded.clear();
  s.query = input.value = '';
  s.selected.clear();
  s.focus = s.anchor = null;
  $('#clear').hidden = true;
  refresh(config?.scroll ?? 0);
  if (!initial) tree.focus({preventScroll:true});
  await local.set({active:s.root.id});
}

function select(id,{ctrlKey=false,shiftKey=false} = {}) {
  if (!id) {
    s.selected.clear();
    s.anchor = null;
  } else {
    if (shiftKey && view.indices.has(s.anchor)) {
      const a = view.indices.get(s.anchor);
      const b = view.indices.get(id);
      if (!ctrlKey) s.selected.clear();
      for (let i = Math.min(a,b); i<=Math.max(a,b); i++) s.selected.add(view.rows[i].node.id);
    } else {
      if (!ctrlKey) s.selected.clear();
      if (ctrlKey && s.selected.has(id)) s.selected.delete(id);
      else s.selected.add(id);
      s.anchor = id;
    }
    s.focus = id;
  }
  view.selection();
}

function expand(id,open=true) {
  if (s.query) {
    if (open) s.folded.delete(id); else s.folded.add(id);
  } else {
    if (open) s.expanded.add(id); else s.expanded.delete(id);
    saveView()?.catch(report);
  }
  refresh();
}
function expandAll(open) {
  s.folded.clear();
  if (!s.query) s.expanded.clear();
  walk(s.root,n => {
    if (n !== s.root && isFolder(n)) {
      if (s.query && !open) s.folded.add(n.id);
      if (!s.query && open) s.expanded.add(n.id);
    }
  });
  refresh();
  saveView()?.catch(report);
}
async function locate(id) {
  const n = s.model.require(id);
  const parents = s.model.ancestors(n);
  if (!parents.includes(s.root)) await switchRoot(n.parentId);
  input.value = '';
  setQuery('');
  for (const p of parents) {
    if (p === s.root) break;
    s.expanded.add(p.id);
  }
  refresh();
  select(id);
  tree.focus({preventScroll:true});
  view.reveal(id,true);
  await saveView();
}

function bindEvents() {
  const entry = e => s.model.get(e.target.closest('.row')?.dataset.id);
  const activate = n => isFolder(n) ? expand(n.id,!view.rows[view.indices.get(n.id)].open) : actions.open(n);
  bindDrag(view,s,{select,expand,commit:actions.commit});
  tree.addEventListener('click',safely(e => {
    const node = entry(e);
    tree.focus({preventScroll:true});
    if (!node) return select(null);
    const button = e.target.closest('button');
    if (button?.dataset.do === 'save') return actions.save(node);
    if (button) {
      if (!s.selected.has(node.id)) select(node.id);
      return actions.context(button,node);
    }
    select(node.id,e);
    if (!e.ctrlKey && !e.shiftKey) return activate(node);
  }));
  tree.onauxclick = safely(e => {
    const n = entry(e);
    if (e.button === 1 && n?.url) { e.preventDefault(); return actions.open(n,'background'); }
  });
  tree.oncontextmenu = e => {
    e.preventDefault();
    const n = entry(e);
    if (!n || !s.selected.has(n.id)) select(n?.id);
    actions.context(e,n);
  };
  tree.addEventListener('scroll',() => {
    dismiss();
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(safely(saveView),120);
  });
  window.addEventListener('pagehide',safely(saveView));
  input.oninput = () => setQuery(input.value);
  $('#clear').onclick = () => { input.value = ''; setQuery(''); input.focus(); };
  $('#expand').onclick = () => expandAll(true);
  $('#collapse').onclick = () => expandAll(false);

  const commands = {
    z:actions.undo,c:()=>actions.copySelected(false),x:()=>actions.copySelected(true),
    v:actions.pasteHere,a:() => {
      s.selected = new Set(view.rows.map(row=>row.node.id));
      view.selection();
    }
  };
  document.addEventListener('keydown',safely(e => {
    if (e.isComposing || $('#dialog').open || !$('#menu').hidden) return;
    const key = e.key;
    if (e.ctrlKey && key.toLowerCase() === 'f') {
      e.preventDefault(); input.focus(); input.select(); return;
    }
    if (key === 'Escape') {
      if (input.value) { input.value = ''; setQuery(''); }
      else select(null);
      tree.focus({preventScroll:true});
      return;
    }
    if (e.target === input && key === 'ArrowDown') {
      e.preventDefault();
      tree.focus({preventScroll:true});
      select(view.rows[0]?.node.id);
      return;
    }
    if (e.target.matches('input,select,textarea,[contenteditable]')) return;
    if (e.ctrlKey && !e.shiftKey && Object.hasOwn(commands,key.toLowerCase())) {
      e.preventDefault();
      return commands[key.toLowerCase()]();
    }
    if (e.altKey && key === 'Enter') { e.preventDefault(); return actions.addHere(); }
    if (e.target.closest('button')) return;
    const index = view.indices.get(s.focus);
    const row = view.rows[index];
    if (!row) return;
    const n = row.node;
    if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Enter','Delete','F2',' '].includes(key)) e.preventDefault();
    if (key === 'Delete') return actions.deleteSelected();
    if (key === 'F2') return actions.editSelected();
    if (key === 'Enter') return activate(n);
    if (key === ' ') return select(n.id,{ctrlKey:true});
    let target;
    if (key === 'ArrowDown') target = view.rows[index+1]?.node;
    if (key === 'ArrowUp') target = view.rows[index-1]?.node;
    if (key === 'ArrowRight' && isFolder(n)) {
      if (!row.open) return expand(n.id);
      if (view.rows[index+1]?.level > row.level) target = view.rows[index+1].node;
    }
    if (key === 'ArrowLeft') {
      if (row.open) return expand(n.id,false);
      if (row.level) target = s.model.get(n.parentId);
    }
    if (target) {
      select(target.id,{shiftKey:e.shiftKey});
      view.reveal(target.id);
    }
  }));
}
function preferences(prefs) {
  if (prefs.settings) {
    s.settings = prefs.settings;
    document.documentElement.dataset.theme = s.settings.theme;
  }
  if (prefs.pins) { s.pins = prefs.pins; if (s.root) nav.render(); }
  if ('undoTop' in prefs) {
    $('#undo').disabled = !prefs.undoTop;
    $('#undo').title = '撤销'+(prefs.undoTop || '')+' (Ctrl+Z)';
  }
  if ('clipboard' in prefs) {
    s.clip = prefs.clipboard;
    view.selection();
  }
}

async function init() {
  setupIcons();
  s.windowId = (await chrome.windows.getCurrent()).id;
  const b = chrome.bookmarks;
  for (const [event,kind] of [[b.onCreated,'created'],[b.onRemoved,'removed'],[b.onChanged,'changed'],[b.onMoved,'moved'],[b.onChildrenReordered,'reordered']]) {
    event.addListener((id,data) => {
      if (loading) { dirty = true; return; }
      if (importing) return;
      try { s.model.event(kind,id,data); schedule(); }
      catch { reload().catch(report); }
    });
  }
  b.onImportBegan.addListener(()=> { importing = true; });
  b.onImportEnded.addListener(()=> { importing = false; reload().catch(report); });
  chrome.runtime.onMessage.addListener(event => {
    if (event.scope !== 'restored') return;
    for (const [oldId,newId] of event.mapping) {
      if (s.expanded.delete(oldId)) s.expanded.add(newId);
    }
    schedule();
  });
  chrome.storage.onChanged.addListener((changes,area) => {
    if (!['local','session'].includes(area)) return;
    const update = {};
    for (const key of ['settings','pins','undoTop','clipboard']) if (key in changes) update[key] = changes[key].newValue;
    preferences(update);
  });
  await reload();
  const prefs = await local.get(['settings','pins','active']);
  preferences({...prefs,...await session.get(['undoTop','clipboard'])});
  await switchRoot(prefs.active ?? s.model.bar.id,true);
  bindEvents();
  document.body.dataset.ready = 'true';
}

init().catch(err => {
  $('#counts').textContent = '加载失败，请重新打开侧边栏';
  report(err);
});
