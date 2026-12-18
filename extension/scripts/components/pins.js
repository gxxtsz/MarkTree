import { isFolder, walk } from '../core/model.js';
import { $, el, field, icon, menu, modal, safely, toast } from './ui.js';

export function bookmarksNav(s,switchRoot,send) {
  const bar = $('#pins');
  let dragging;
  let lastKey;
  async function pin(id,enabled,before) {
    if (id === s.model.bar.id) return;
    await send({type:'pin',id,enabled,before});
    if (!before) toast(enabled ? '已固定目录':'已取消固定');
  }
  const pinned = id => s.pins.includes(id) || s.model.bar.id === id;
  function render() {
    $('#root-name').textContent = s.model.name(s.root);
    $('#root').title = '切换根目录 · '+s.model.name(s.root);
    const nodes = [...new Set([s.model.bar.id,...s.pins])].map(id => s.model.get(id)).filter(isFolder);
    const key = JSON.stringify([s.root.id,...nodes.map(n => [n.id,s.model.name(n)])]);
    if (key === lastKey) return;
    lastKey = key;
    bar.replaceChildren();
    for (const node of nodes) {
      const id = node.id;
      const tab = el('button','pin',s.model.name(node));
      tab.title = [...s.model.ancestors(node).reverse(),node].map(n=>s.model.name(n)).join(' / ');
      tab.dataset.id = id;
      tab.setAttribute('aria-pressed',id === s.root.id);
      tab.onclick = safely(() => switchRoot(id));
      if (id !== s.model.bar.id) {
        tab.draggable = true;
        tab.oncontextmenu = e => {
          e.preventDefault();
          menu(e,[['unpin','取消固定',() => pin(id,false)]]);
        };
        tab.ondragstart = e => {
          dragging = id;
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('application/x-marktree-pin',id);
          tab.classList.add('moving');
        };
        tab.ondragend = () => { dragging = null; tab.classList.remove('moving'); };
        const front = e => e.clientX < tab.getBoundingClientRect().left + tab.offsetWidth/2;
        tab.ondragover = e => {
          if (!dragging || dragging === id) return;
          e.preventDefault();
          tab.dataset.side = front(e) ? 'left':'right';
          if (e.clientX > bar.getBoundingClientRect().right-15) bar.scrollLeft += 12;
          if (e.clientX < bar.getBoundingClientRect().left+15) bar.scrollLeft -= 12;
        };
        tab.ondragleave = () => delete tab.dataset.side;
        tab.ondrop = safely(e => {
          e.preventDefault();
          delete tab.dataset.side;
          if (!dragging || dragging === id) return;
          const rest = s.pins.filter(n => n !== dragging);
          const before = front(e) ? id : rest[rest.indexOf(id)+1];
          return send({type:'pin',id:dragging,enabled:true,before});
        });
      }
      bar.append(tab);
    }
    bar.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  async function choose(fix) {
    const [group,search] = field('查找文件夹','');
    const list = el('div','picker');
    const folders = [];
    walk(s.model.root,n => { if (isFolder(n)) folders.push(n); });
    let choice = null;
    const redraw = () => {
      const term = search.value.toLowerCase().trim();
      list.replaceChildren();
      for (const n of folders) {
        const text = s.model.name(n);
        if (!text.toLowerCase().includes(term)) continue;
        const button = el('button','choice');
        button.type = 'button';
        button.disabled = fix && pinned(n.id);
        const path = s.model.ancestors(n).reverse().slice(1).map(p => s.model.name(p)).join(' / ');
        const label = el('span','',text);
        if (path) label.append(el('small','',path));
        button.title = [path,text].filter(Boolean).join(' / ');
        button.append(icon('folder'),label);
        if ((fix && pinned(n.id)) || (!fix && n.id === s.root.id)) button.append(icon('check'));
        button.onclick = () => { choice = n.id; button.form.requestSubmit(); };
        list.append(button);
      }
      if (!list.children.length) list.append(el('p','','未找到文件夹'));
    };
    redraw();
    search.oninput = redraw;
    const accepted = await modal(fix ? '添加固定目录':'切换根目录',[group,list],fix ? '固定':'打开',false,() => {
      choice ??= folders.filter(n => (!fix || !pinned(n.id)) && s.model.name(n).toLowerCase().includes(search.value.toLowerCase().trim()))[0]?.id;
      if (!choice) return '没有可用的目录';
    });
    if (accepted) {
      if (fix) await pin(choice,true);
      await switchRoot(choice);
    }
  }
  bar.onwheel = e => {
    if (bar.scrollWidth > bar.clientWidth) {
      e.preventDefault();
      bar.scrollLeft += e.deltaY || e.deltaX;
    }
  };
  $('#root').onclick = safely(() => choose(false));
  $('#pin-add').onclick = safely(() => choose(true));
  return {render,pin,pinned};
}
