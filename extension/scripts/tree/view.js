import { isFolder, nameOf, project, webpage } from '../core/model.js';
import { $, action, el, icon, highlight } from '../components/ui.js';

const height = 28;
export class TreeView {
  constructor(state) {
    this.state = state;
    this.element = $('#tree');
    this.list = $('#rows');
    this.rows = [];
    this.rendered = new Map();
    this.element.addEventListener('scroll',() => this.paint());
    new ResizeObserver(() => this.paint(true)).observe(this.element);
  }
  update(scroll) {
    const s = this.state;
    this.info = project(s.root,s.expanded,s.query,s.folded);
    this.rows = this.info.rows;
    this.indices = new Map(this.rows.map((row,i) => [row.node.id,i]));
    for (const id of s.selected) if (!this.indices.has(id)) s.selected.delete(id);
    if (!this.indices.has(s.focus)) s.focus = this.rows[0]?.node.id;
    this.list.style.height = (this.rows.length*height) + 'px';
    if (scroll != null) this.element.scrollTop = scroll;
    const empty = $('#empty');
    empty.hidden = !!this.rows.length;
    if (!empty.hidden) {
      empty.replaceChildren(icon(s.query ? 'search':'open'),
        el('strong','',s.query ? '没有匹配的书签':'这个文件夹还没有书签'),
        el('span','',s.query ? '换个关键词，或清空搜索':'点击上方星标收藏当前网页，或拖入链接'));
    }
    this.paint(true);
  }
  paint(force=false) {
    const s = this.state;
    const top = this.element.scrollTop;
    const start = Math.max(0,Math.floor(top/height)-7);
    const end = Math.min(this.rows.length,Math.ceil((top+this.element.clientHeight)/height)+7);
    // 滚动时复用已有行，拖动源留在文档内，确保能收到 dragend。
    for (const [id,item] of this.rendered) {
      const i = this.indices?.get(id);
      if ((force || i == null || i < start || i >= end) && !item.classList.contains('drag-source')) {
        item.remove();
        this.rendered.delete(id);
      }
    }
    const maxIndent = Math.max(32,this.element.clientWidth-167);
    for (let i=start; i<end; i++) {
      const {node,level,open} = this.rows[i];
      let item = this.rendered.get(node.id);
      if (!item) {
        item = this.row(node,level,open);
        this.rendered.set(node.id,item);
        this.list.append(item);
      }
      item.style.top = (i*height) + 'px';
      item.style.setProperty('--indent',Math.min(level*16,maxIndent) + 'px');
      item.setAttribute('aria-posinset',i+1);
      item.setAttribute('aria-setsize',this.rows.length);
    }
    this.selection();
  }
  selection() {
    if (!this.info) return;
    const s = this.state;
    const cut = new Set(s.clip?.cut ? s.clip.ids : []);
    for (const [id,item] of this.rendered) {
      item.classList.toggle('focused',id === s.focus);
      item.classList.toggle('cut',cut.has(id));
      item.setAttribute('aria-selected',s.selected.has(id));
    }
    if (s.focus) this.element.setAttribute('aria-activedescendant','row-'+s.focus);
    else this.element.removeAttribute('aria-activedescendant');
    const {bookmarks,folders,hits} = this.info;
    $('#counts').textContent = s.selected.size > 1 ? '已选 '+s.selected.size+' 项' :
      s.query ? hits+' 个匹配项' : bookmarks+' 个书签  ·  '+folders+' 个文件夹';
  }
  row(n,level,open) {
    const item = el('div','row');
    const s = this.state;
    const folder = isFolder(n);
    const label = s.model.name(n);
    item.setAttribute('role','treeitem');
    item.setAttribute('aria-level',level+1);
    item.setAttribute('aria-label',label);
    item.id = 'row-'+n.id;
    item.dataset.id = n.id;
    item.draggable = !n.folderType && !n.unmodifiable;
    item.title = [nameOf(n),n.url].filter(Boolean).join('\n');
    const arrow = el('span','arrow');
    const text = el('span','node-text');
    const tools = el('span','row-tools');
    item.append(arrow);
    if (folder) {
      item.classList.add('folder');
      item.setAttribute('aria-expanded',open);
      if (n.children.length) arrow.append(icon(open ? 'down':'right'));
      item.append(icon(open ? 'open':'folder'));
      if (!n.unmodifiable) {
        const add = action('plus','收藏当前网页到此目录');
        add.dataset.do = 'save';
        tools.append(add);
      }
    } else if (webpage(n.url)) {
      const img = el('img','favicon');
      img.draggable = false;
      img.alt = '';
      const url = new URL(chrome.runtime.getURL('/_favicon/'));
      url.searchParams.set('pageUrl',n.url);
      url.searchParams.set('size','32');
      img.onerror = () => img.replaceWith(icon('globe'));
      img.src = url.href;
      item.append(img);
    } else item.append(icon('globe'));
    highlight(text,label,s.query);
    item.append(text);
    if (s.query && n.url?.toLowerCase().includes(s.query.toLowerCase()) && !text.querySelector('mark')) {
      const link = el('span','match-url');
      const index = n.url.toLowerCase().indexOf(s.query.toLowerCase());
      const domain = n.url.indexOf('://')+3;
      const start = index < domain ? 0 : Math.max(index-5,domain);
      highlight(link,(start > domain ? '…':'')+n.url.slice(start),s.query);
      item.append(link);
    }
    if (n.unmodifiable) item.append(icon('lock'));
    const more = action('more','更多操作');
    more.dataset.do = 'menu';
    tools.append(more);
    item.append(tools);
    return item;
  }
  reveal(id,center=false) {
    const i = this.indices.get(id);
    if (i == null) return;
    const y = i*height;
    const {element} = this;
    if (center) element.scrollTop = y-element.clientHeight/2+height/2;
    else if (y < element.scrollTop) element.scrollTop = y;
    else if (y+height > element.scrollTop+element.clientHeight) element.scrollTop = y+height-element.clientHeight;
    this.paint();
  }
}
