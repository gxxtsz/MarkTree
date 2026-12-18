import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Model,project,webpage,snapshot,canDrop,editable,selectionStats,writable} from '../extension/scripts/core/model.js';
import {Transaction,remap} from '../extension/scripts/core/transaction.js';

function sample() {
  return new Model({id:'0',title:'',children:[
    {id:'1',title:'书签栏',folderType:'bookmarks-bar',parentId:'0',children:[
      {id:'3',parentId:'1',title:'开发',children:[
        {id:'4',parentId:'3',title:'JS',url:'https://test.local/a'},
        {id:'5',parentId:'3',title:'入门',children:[]}]},
      {id:'6',parentId:'1',title:'主页',url:'https://example.org/'}
    ]},
    {id:'2',parentId:'0',unmodifiable:'managed',title:'公司',folderType:'managed',children:[]}
  ]});
}
test('只读保护、去除嵌套选区、禁止循环移动',()=>{
  const m = sample();
  assert.equal(m.bar.id,'1');
  assert.equal(editable(m.bar),false);
  assert.equal(writable(m.bar),true);
  assert.equal(writable(m.get('2')),false);
  assert.equal(writable(m.root),false);
  assert.deepEqual(m.top(['6','4','3']).map(n=>n.id),['3','6']);
  assert.equal(canDrop(m,[m.get('3')],m.get('5')),false);
  assert.deepEqual(selectionStats(m.top(['3','6'])),{links:2,folders:2});
  const tx = new Transaction(m,{});
  assert.throws(()=>tx.prepare({type:'move',ids:['3'],parentId:'2'}),/写入/);
  assert.throws(()=>tx.prepare({type:'move',ids:['3'],parentId:'5'}),/子目录/);
  assert.throws(()=>tx.prepare({type:'delete',ids:['3'],confirmed:[]}),/变化/);
});
test('本地和账号书签栏按稳定类型和同步状态区分',()=>{
  const m = sample();
  m.insert({id:'7',folderType:'bookmarks-bar',title:'账号',syncing:true},'0',2);
  assert.equal(m.bar.id,'7');
  assert.match(m.name(m.get('1')),/本机/);
  assert.match(m.name(m.get('7')),/账号/);
});
test('多级搜索和临时折叠不污染原始展开状态',()=>{
  const m=sample(),expanded=new Set();
  assert.equal(project(m.bar,expanded).rows.length,2);
  assert.deepEqual(project(m.bar,expanded,'TEST').rows.map(r=>r.node.id),['3','4']);
  assert.equal(project(m.bar,expanded,'开发').hits,1);
  assert.equal(project(m.bar,expanded,'入门',new Set(['3'])).rows.length,1);
  assert.equal(expanded.size,0);
  assert.equal(webpage('javascript:alert(1)'),null);
  assert.equal(webpage('data:text/html,abc'),null);
  assert.equal(webpage('xxx'),null);
  assert.equal(webpage('https://test.local'),'https://test.local/');
});
test('原生新增、重命名、移动、重排和删除事件',()=>{
  const m=sample();
  m.event('created','7',{id:'7',title:'新建',parentId:'3',index:1,children:[]});
  m.event('changed','7',{title:'更名'});
  m.event('moved','7',{parentId:'1',index:2});
  m.event('reordered','1',{childIds:['7','3','6']});
  assert.deepEqual(m.bar.children.map(n=>n.title),['更名','开发','主页']);
  m.event('removed','3',{});
  assert.equal(m.get('4'),undefined);
});
test('批量创建中途失败可逆序清理，避免半棵目录残留',async()=>{
  const m=sample();
  let count=0;
  const removed=[];
  const api={
    async create(data){ if (++count === 3) throw new Error('模拟失败'); return {...data,id:'n'+count}; },
    async getSubTree(id){return [m.get(id)];},
    async removeTree(id){removed.push(id);}
  };
  const tx = new Transaction(m,api);
  const req = {type:'copy',ids:['3'],parentId:'1'};
  await assert.rejects(tx.run(req,tx.prepare(req)),/模拟失败/);
  await new Transaction(m,api).reverse(tx.steps);
  assert.deepEqual(removed,['n1']);
  assert.equal(m.nodes.size,7);
});
test('删除后 ID 重建只替换节点引用，避免修改同值标题',()=>{
  const m=sample();
  const record={steps:[{id:'3',from:'1',tree:snapshot(m.get('3')),data:{title:'4'}}],
    parents:[{id:'1',children:['3','6']}],pins:[{id:'3',index:0}]};
  remap(record,new Map([['3','8'],['4','9']]));
  assert.equal(record.steps[0].data.title,'4');
  assert.equal(record.steps[0].tree.children[0].id,'9');
  assert.equal(record.pins[0].id,'8');
  assert.deepEqual(record.parents[0].children,['8','6']);
});
test('千级和万级书签树的可见行与搜索',t=>{
  for (const size of [1000,10000]) {
    const m = sample();
    const folder = m.get('5');
    for(let i=0;i<size;i++) m.insert({id:'b'+i,title:'网页 '+i,url:'https://site.test/'+i},folder.id,i);
    const start = performance.now();
    const expanded = new Set(['3','5']);
    assert.equal(project(m.bar,expanded).rows.length,size+4);
    const found=project(m.bar,expanded,'网页 '+(size-1));
    assert.equal(found.hits,1);
    assert.equal(found.rows.length,3);
    t.diagnostic(size+' 条书签展开并搜索耗时 '+(performance.now()-start).toFixed(1)+' ms');
  }
});
