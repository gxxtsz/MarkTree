// 索引使用浏览器提供的实际节点 ID，目录和同名书签都允许重复。
export const isFolder = node => !!node && node.url === undefined;
export const editable = node => !!node?.parentId && !node.folderType && !node.unmodifiable;
export const writable = node => isFolder(node) && !!node.parentId && !node.unmodifiable;
export const nameOf = n => !n?.parentId ? '全部书签' : n.title || n.url || '未命名文件夹';
export const conflict = '书签已在其他位置发生变化，请检查后重试';
export function check(ok, message = conflict) {
  if (!ok) throw new Error(message);
}

export function webpage(value) {
  try {
    const url = new URL(value);
    if (['https:', 'http:'].includes(url.protocol)) return url.href;
  } catch { /* 无效链接由上层提示。 */ }
  return null;
}

export function walk(root, visit) {
  const stack = [root];
  while (stack.length) {
    const node = stack.pop();
    visit(node);
    if (node.children) for (let i = node.children.length - 1; i >= 0; i--) stack.push(node.children[i]);
  }
}

// 省略时间戳等不能通过书签接口写回的元数据。
export function snapshot(node) {
  const {id,title,url} = node;
  return isFolder(node) ? {id,title,children:(node.children || []).map(snapshot)} : {id,title,url};
}

export class Model {
  constructor(root) {
    this.root = root;
    this.nodes = new Map();
    this.index(root);
  }
  index(root) {
    walk(root, node => {
      if (isFolder(node)) node.children ??= [];
      this.nodes.set(node.id, node);
    });
  }
  get(id) { return this.nodes.get(id); }
  require(id) {
    const node = this.get(id);
    check(node);
    return node;
  }
  get bar() {
    const bars = this.root.children.filter(n => n.folderType === 'bookmarks-bar');
    return bars.find(n => n.syncing) || bars[0] || this.root.children.find(writable) || this.root;
  }
  name(node) {
    let text = nameOf(node);
    if (node.folderType && this.root.children.some(n => n !== node && n.folderType === node.folderType)) {
      text += node.syncing ? ' · 账号' : ' · 本机';
    }
    return text;
  }
  ancestors(node) {
    const result = [];
    for (let n = this.get(node.parentId); n; n = this.get(n.parentId)) result.push(n);
    return result;
  }
  // 去除已由父目录覆盖的项，始终按树中的实际顺序执行。
  top(ids) {
    const keep = new Set(ids);
    const result = [];
    const stack = [this.root];
    while (stack.length) {
      const n = stack.pop();
      if (keep.has(n.id)) result.push(n);
      else if (n.children) for (let i = n.children.length-1; i >= 0; i--) stack.push(n.children[i]);
    }
    return result;
  }
  childIndex(parent, before) {
    if (before == null) return parent.children.length;
    const index = parent.children.findIndex(n => n.id === before);
    check(index >= 0);
    return index;
  }
  next(n) {
    const p = this.require(n.parentId);
    return p.children[this.childIndex(p,n.id)+1]?.id ?? null;
  }
  insert(node, parentId, index) {
    const p = this.require(parentId);
    node.parentId = parentId;
    this.index(node);
    p.children.splice(index,0,node);
  }
  remove(id) {
    const node = this.require(id);
    const p = this.require(node.parentId);
    p.children.splice(this.childIndex(p,id),1);
    walk(node, n => this.nodes.delete(n.id));
  }
  move(id, parentId, index) {
    const n = this.require(id);
    const p = this.require(n.parentId);
    p.children.splice(this.childIndex(p,id),1);
    n.parentId = parentId;
    this.require(parentId).children.splice(index,0,n);
  }
  // 从其他窗口或原生书签管理器传来的变更只更新受影响分支。
  event(kind,id,data) {
    if (kind === 'created') {
      if (!this.get(id)) this.insert(data,data.parentId,data.index);
    } else if (kind === 'removed') {
      if (this.get(id)) this.remove(id);
    } else if (kind === 'changed') Object.assign(this.require(id),data);
    else if (kind === 'moved') this.move(id,data.parentId,data.index);
    else if (kind === 'reordered') {
      const p = this.require(id);
      check(p.children.length === data.childIds.length);
      p.children = data.childIds.map(child => this.require(child));
    }
  }
}

// 只投影展开分支。搜索时保留命中的祖先并临时展开，不修改浏览状态。
export function project(root, expanded, query = '', folded = new Set()) {
  const key = query.trim().toLowerCase();
  let bookmarks = 0, folders = 0, hits = 0;
  const visible = new Set();
  function scan(n) {
    let found = false;
    if (n !== root) {
      if (isFolder(n)) folders++; else bookmarks++;
      if (key && (nameOf(n).toLowerCase().includes(key) || n.url?.toLowerCase().includes(key))) {
        found = true;
        hits++;
      }
    }
    if (n.children) for (const c of n.children) if (scan(c)) found = true;
    if (found) visible.add(n.id);
    return found;
  }
  scan(root);
  const rows = [];
  function branch(n,level) {
    if (key && !visible.has(n.id)) return;
    const open = isFolder(n) && (key ? !folded.has(n.id) : expanded.has(n.id));
    rows.push({node:n,level,open});
    if (open) for (const child of n.children) branch(child,level+1);
  }
  for (const child of root.children) branch(child,0);
  return {rows,bookmarks,folders,hits};
}

export function selectionStats(nodes) {
  let links = 0, folders = 0;
  for (const node of nodes) walk(node, n => isFolder(n) ? folders++ : links++);
  return {links,folders};
}

export function canDrop(model, nodes, destination) {
  return writable(destination) && !nodes.includes(destination) &&
    !model.ancestors(destination).some(n => nodes.includes(n));
}
