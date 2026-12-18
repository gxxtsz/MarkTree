import { canDrop, isFolder, webpage, writable } from '../core/model.js';
import { el, safely, toast } from '../components/ui.js';

export function linkFrom(transfer) {
  const text = transfer.getData('text/uri-list') || transfer.getData('text/plain');
  return webpage(text.split(/\r?\n/).find(line => line.trim() && !line.startsWith('#'))?.trim());
}

// 拖放使用实际相邻节点作锚点，不根据可见行推算文件夹内的下标。
export function landing(model,root,source,target,ratio,search) {
  const inside = !target || (isFolder(target) && ratio >= .25 && ratio <= .75);
  if (search && (!target || !inside)) return null;
  const parent = inside ? (target ?? root) : model.get(target.parentId);
  if (!writable(parent) || !canDrop(model,source,parent)) return null;
  if (inside) return {parentId:parent.id,position:'inside'};
  const after = ratio >= .5;
  return {parentId:parent.id,before:after ? model.next(target) : target.id,position:after ? 'after':'before'};
}

export function bindDrag(view,state,{select,expand,commit}) {
  const tree = view.element;
  let source = [], dragging = null, hovered, delay, indicator, frame, last, speed;
  let suppressClick = false, reachedEdge = false;
  function clearHover() {
    clearTimeout(delay);
    hovered = null;
    indicator?.classList.remove('inside','after','before');
    indicator = null;
    tree.classList.remove('inside');
  }
  function finish() {
    clearHover();
    cancelAnimationFrame(frame);
    frame = null;
    last = null;
    speed = 0;
    dragging?.classList.remove('drag-source');
    if (dragging) {
      suppressClick = true;
      setTimeout(() => { suppressClick = false; },70);
    }
    if (reachedEdge) {
      // Chrome 在边缘按 Esc 后仍可能沿用原生拖动滚速。同步重建滚动区域，
      // 在下一帧绘制前还原位置和焦点，避免与扩展的自动滚动叠加。
      const top = tree.scrollTop;
      const focused = tree.contains(document.activeElement);
      tree.hidden = true;
      void tree.offsetHeight;
      tree.hidden = false;
      tree.scrollTop = top;
      if (focused) tree.focus({preventScroll:true});
      reachedEdge = false;
    }
    dragging = null;
    source = [];
    view.paint(true);
  }
  tree.addEventListener('click',e => {
    if (suppressClick) { e.preventDefault(); e.stopImmediatePropagation(); }
  },true);
  tree.addEventListener('dragstart',e => {
    const row = e.target.closest('.row');
    if (!row || e.target.closest('button') || !row.draggable) { e.preventDefault(); return; }
    const id = row.dataset.id;
    if (!state.selected.has(id)) select(id);
    const nodes = state.model.top(state.selected);
    if (nodes.some(n => n.folderType || n.unmodifiable)) {
      e.preventDefault();
      toast('选区包含系统目录或只读书签');
      return;
    }
    source = nodes.map(n => n.id);
    dragging = row;
    row.classList.add('drag-source');
    e.dataTransfer.effectAllowed = 'copyMove';
    e.dataTransfer.setData('application/x-marktree','selection');
    const ghost = el('div','ghost',nodes.length > 1 ? '移动或复制 '+nodes.length+' 项' : state.model.name(nodes[0]));
    document.body.append(ghost);
    e.dataTransfer.setDragImage(ghost,8,12);
    requestAnimationFrame(() => ghost.remove());
  });

  function locate(x,y) {
    const hit = document.elementFromPoint(x,y);
    if (!tree.contains(hit)) { clearHover(); return null; }
    const row = hit.closest('.row');
    const target = row && state.model.get(row.dataset.id);
    const sources = source.map(id => state.model.get(id));
    const ratio = row ? (y-row.getBoundingClientRect().top)/row.offsetHeight : .5;
    const drop = sources.every(Boolean) && landing(state.model,state.root,sources,target,ratio,state.query);
    const point = row || tree;
    if (!drop) { clearHover(); return null; }
    if (indicator !== point || !point.classList.contains(drop.position)) {
      clearHover();
      indicator = point;
      point.classList.add(drop.position);
    }
    if (drop.position === 'inside' && row && row.getAttribute('aria-expanded') === 'false' && hovered !== target.id) {
      hovered = target.id;
      delay = setTimeout(() => {
        expand(target.id);
        if (last) locate(...last);
      },500);
    }
    return drop;
  }

  function scroll() {
    frame = null;
    if (speed && last) {
      const y = tree.scrollTop;
      tree.scrollTop += speed;
      if (tree.scrollTop !== y) {
        view.paint();
        locate(...last);
        frame = requestAnimationFrame(scroll);
      }
    }
  }
  function over(e) {
    e.preventDefault();
    const external = !source.length;
    if (external && !e.dataTransfer.types.some(t => ['text/uri-list','text/plain'].includes(t))) {
      e.dataTransfer.dropEffect = 'none';
      return;
    }
    last = [e.clientX,e.clientY];
    const rect = tree.getBoundingClientRect();
    const offset = e.clientY-rect.top;
    speed = offset < 30 ? -7 : offset > rect.height-30 ? 7 : 0;
    if (speed) reachedEdge = true;
    if (speed && !frame) frame = requestAnimationFrame(scroll);
    const drop = locate(...last);
    e.dataTransfer.dropEffect = drop ? (external || e.ctrlKey ? 'copy':'move') : 'none';
  }
  tree.addEventListener('dragenter',over);
  tree.addEventListener('dragover',over);
  tree.addEventListener('dragleave',e => {
    if (!tree.contains(e.relatedTarget)) { clearHover(); last = null; speed = 0; }
  });
  tree.addEventListener('drop',safely(async e => {
    e.preventDefault();
    const drop = locate(e.clientX,e.clientY);
    const ids = source;
    finish();
    if (!drop) return;
    if (ids.length) {
      await commit({type:e.ctrlKey ? 'copy':'move',ids,...drop});
    } else {
      const url = linkFrom(e.dataTransfer);
      if (!url) { toast('只能拖入 HTTP 或 HTTPS 网页链接'); return; }
      await commit({type:'create',data:{title:url,url},...drop});
    }
  }));
  document.addEventListener('dragend',() => { if (dragging) finish(); });
  document.addEventListener('drop',e => e.preventDefault());
}
