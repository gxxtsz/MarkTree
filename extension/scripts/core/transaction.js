import { check, conflict, snapshot, isFolder, writable, editable, canDrop } from './model.js';

// Chrome 存储层可能重排对象键，子节点数组的顺序则必须完全一致。
function same(a,b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(k => Object.hasOwn(b,k) && same(a[k],b[k]));
}
const fields = n => isFolder(n) ? {title:n.title} : {title:n.title,url:n.url};
const idsOf = n => n.children.map(c => c.id);
const label = {create:'新建',save:'收藏',edit:'编辑',move:'移动',copy:'复制',delete:'删除'};

// 恢复已删除的目录会分配新 ID。只更新标识符，不碰标题和网址里的数字。
export function remap(record, map) {
  const get = id => map.get(id) ?? id;
  const mapTree = n => {
    n.id = get(n.id);
    n.children?.forEach(mapTree);
  };
  for (const step of record.steps) {
    for (const key of ['id','parentId','next','from']) if (key in step) step[key] = get(step[key]);
    if (step.tree) mapTree(step.tree);
  }
  for (const parent of record.parents) {
    parent.id = get(parent.id);
    parent.children = parent.children.map(get);
  }
  for (const pin of record.pins || []) pin.id = get(pin.id);
  return record;
}

function requireTarget(model,id) {
  const target = model.require(id);
  check(writable(target),'请选择一个可写入的文件夹');
  return target;
}

export class Transaction {
  constructor(model, bookmarks) {
    this.model = model;
    this.api = bookmarks;
    this.steps = [];
    this.touched = new Set();
    this.mapping = new Map();
  }

  // 记录相邻节点而非固定下标。Chrome 在移除源节点前计算目标下标。
  async move(node, parent, next) {
    const m = this.model;
    check(editable(node) && canDrop(m,[node],parent),'不能移动至自身、子目录或只读目录');
    const oldNext = m.next(node);
    if (node.parentId === parent.id && (oldNext === next || next === node.id)) return;
    const index = m.childIndex(parent,next);
    const inverse = {type:'move',id:node.id,parentId:node.parentId,next:oldNext,expected:fields(node),from:parent.id};
    const result = await this.api.move(node.id,{parentId:parent.id,index});
    this.touched.add(node.parentId);
    this.touched.add(parent.id);
    m.move(node.id,parent.id,result.index);
    this.steps.unshift(inverse);
  }

  async edit(node, data) {
    check(editable(node),'该节点受浏览器保护');
    if (same(fields(node),data)) return;
    const old = fields(node);
    const result = await this.api.update(node.id,data);
    Object.assign(node,fields(result));
    this.steps.unshift({type:'edit',id:node.id,parentId:node.parentId,data:old,expected:fields(node)});
  }

  async remove(node) {
    check(editable(node),'该节点受浏览器保护');
    const tree = snapshot(node);
    const inverse = {type:'restore',tree,parentId:node.parentId,next:this.model.next(node)};
    // 确认框显示期间或批量操作中，外部可能刚向目录添加了内容。
    const [live] = await this.api.getSubTree(node.id);
    check(live?.parentId === node.parentId && same(snapshot(live),tree));
    if (isFolder(node)) await this.api.removeTree(node.id);
    else await this.api.remove(node.id);
    this.steps.unshift(inverse);
    this.touched.add(node.parentId);
    this.model.remove(node.id);
  }

  async create(tree,parent,next,restore = false) {
    const m = this.model;
    const insert = async (source,p,index) => {
      const n = await this.api.create({...fields(source),parentId:p.id,index});
      m.insert(n,p.id,n.index);
      if (restore) this.mapping.set(source.id,n.id);
      return n;
    };
    const root = await insert(tree,parent,m.childIndex(parent,next));
    const addChildren = async (source,p) => {
      for (const child of source.children || []) {
        const n = await insert(child,p,p.children.length);
        if (child.children) await addChildren(child,n);
      }
    };
    this.touched.add(parent.id);
    try {
      await addChildren(tree,root);
    } finally {
      // 即使复制中途失败也能移除已创建的半棵树。
      this.steps.unshift({type:'remove',id:root.id,parentId:parent.id,tree:snapshot(root)});
    }
    return root;
  }

  // 写入前完整检查选区、确认时的内容和目标位置。
  prepare(req) {
    const m = this.model;
    const ids = req.ids || [];
    ids.forEach(id => m.require(id));
    const nodes = m.top(ids);
    const target = req.parentId ? requireTarget(m,req.parentId) : null;
    if (req.type === 'delete') {
      check(nodes.length && same(nodes.map(snapshot),req.confirmed), '待删除内容已经变化，请重新确认');
    }
    if (['move','edit','delete'].includes(req.type)) {
      check(nodes.length && nodes.every(editable),'不能修改浏览器系统目录或只读书签');
    }
    if (req.type === 'edit') {
      check(nodes.length === 1 && same(fields(nodes[0]),req.original));
    }
    if (['copy','move'].includes(req.type) && !req.trees) {
      check(nodes.length && canDrop(m,nodes,target),'不能放入自身或子目录');
    }
    let next = req.before ?? null;
    if (target && next) {
      let index = m.childIndex(target,next);
      const moving = new Set(req.type === 'move' ? ids : []);
      while (moving.has(target.children[index]?.id)) index++;
      next = target.children[index]?.id ?? null;
    }
    const unchanged = req.type === 'move' && nodes.every((node,i) =>
      node.parentId === target.id && m.next(node) === (nodes[i+1]?.id ?? next));
    return {nodes,target,next,unchanged};
  }

  async run(req,{nodes,target,next,unchanged}) {
    const result = [];
    if (unchanged) return {};
    switch (req.type) {
      case 'save':
      case 'create': {
        const found = req.type === 'save' && target.children.find(c => c.url === req.data.url);
        if (found) return {existing:found.id};
        result.push((await this.create(req.data,target,next)).id);
        break;
      }
      case 'copy':
        for (const tree of req.trees || nodes.map(snapshot)) result.push((await this.create(tree,target,next)).id);
        break;
      case 'move':
        for (const n of nodes) {
          await this.move(n,target,next);
          result.push(n.id);
        }
        break;
      case 'edit':
        await this.edit(nodes[0],req.data);
        result.push(nodes[0].id);
        break;
      case 'delete':
        for (const n of nodes) await this.remove(n);
        break;
      default: throw new Error('不支持的操作');
    }
    return {ids:result};
  }

  record(type,pins) {
    const parents = [...this.touched].map(id => this.model.get(id)).filter(Boolean)
      .map(n => ({id:n.id,children:idsOf(n)}));
    const removed = pins.map((id,index) => ({id,index})).filter(p => !this.model.get(p.id));
    return {id:crypto.randomUUID(),label:label[type],steps:this.steps,parents,pins:removed};
  }

  validate(record) {
    const m = this.model;
    for (const p of record.parents) {
      const parent = requireTarget(m,p.id);
      check(same(idsOf(parent),p.children),conflict);
    }
    for (const s of record.steps) {
      if (s.type === 'restore') {
        check(!m.get(s.tree.id));
        requireTarget(m,s.parentId);
      } else {
        const node = m.require(s.id);
        check(editable(node) && node.parentId === (s.from ?? s.parentId));
        if (s.expected) check(same(fields(node),s.expected));
        if (s.type === 'remove') check(same(snapshot(node),s.tree));
      }
    }
  }

  async reverse(steps) {
    const m = this.model;
    const lookup = id => this.mapping.get(id) ?? id;
    for (const s of steps) {
      const id = lookup(s.id);
      const parentId = lookup(s.parentId);
      const next = lookup(s.next);
      if (s.type === 'move') await this.move(m.require(id),requireTarget(m,parentId),next);
      if (s.type === 'edit') await this.edit(m.require(id),s.data);
      if (s.type === 'restore') await this.create(s.tree,requireTarget(m,parentId),next,true);
      if (s.type === 'remove') await this.remove(m.require(id));
    }
  }
}
