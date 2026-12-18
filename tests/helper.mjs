import {chromium} from 'playwright';
import {existsSync} from 'node:fs';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';

const base = new URL('../output/playwright/',import.meta.url);
const extension = process.env.MARKTREE_EXTENSION || fileURLToPath(new URL('../extension',import.meta.url));
const chromeInstalled = process.platform === 'win32' && existsSync(process.env.ProgramFiles+'\\Google\\Chrome\\Application\\chrome.exe');
const channel = process.env.MARKTREE_BROWSER || (chromeInstalled ? 'chrome':'chromium');
export async function launch(t,profile='',viewport={width:364,height:730}) {
  await mkdir(base,{recursive:true});
  const ctx = await chromium.launchPersistentContext(profile,{
    channel,headless:true,viewport,locale:'zh-CN',
    ignoreDefaultArgs:['--disable-extensions'],
    args:['--enable-unsafe-extension-debugging','--no-first-run','--disable-sync']
  });
  const errors = [];
  ctx.on('weberror',e=>errors.push(e.error().message));
  t.after(async()=>{await ctx.close();assert.deepEqual(errors,[]);});
  await ctx.route('https://**/*',route=>route.fulfill({contentType:'text/html; charset=utf-8',
    body:'<title>测试页面 '+new URL(route.request().url()).hostname+'</title><a href="https://example.test/">链接</a>'}));
  const cdp = await ctx.browser().newBrowserCDPSession();
  const {id} = await cdp.send('Extensions.loadUnpacked',{path:extension});
  const url = 'chrome-extension://'+id+'/sidepanel.html';
  const page = ctx.pages()[0];
  page.setDefaultTimeout(4000);
  await page.goto(url);
  await page.waitForSelector('body[data-ready]');
  const roots = await page.evaluate(async()=>(await chrome.bookmarks.getTree())[0]);
  const bar = roots.children.find(n=>n.folderType==='bookmarks-bar').id;
  const other = roots.children.find(n=>n.folderType==='other').id;
  const send = async req => {
    const response = await page.evaluate(q=>chrome.runtime.sendMessage({...q,scope:'marktree'}),req);
    if (!response.ok) throw new Error(response.error);
    return response.value;
  };
  const create = (title,parentId=bar,url) => page.evaluate(data=>chrome.bookmarks.create(data).then(n=>n.id),{title,parentId,...(url?{url}:{})});
  const link = (title,parentId=bar,url) => create(title,parentId,url || 'https://'+title.toLowerCase()+'.test/');
  const children = (id=bar) => page.evaluate(id=>chrome.bookmarks.getChildren(id),id);
  const titles = async id => (await children(id)).map(n=>n.title);
  const snapshot = async (name,p=page) => p.screenshot({path:fileURLToPath(new URL(name+'.png',base))});
  return {ctx,cdp,id,url,page,bar,other,send,create,link,children,titles,snapshot};
}

export const row = (page,title) => page.getByRole('treeitem',{name:title,exact:true});
export const option = (page,text) => page.getByRole('menuitem',{name:text});
export const submit = page=>page.locator('dialog button[type=submit]').click();
export const toast = page=>page.locator('#toast span').first();

export async function drag(page,from,to,ratio=.5,ctrl=false) {
  const a = await from.boundingBox(),b = await to.boundingBox();
  assert.ok(a && b);
  const x = a.x+a.width*.45;
  const y = a.y+a.height/2;
  if (ctrl) await page.keyboard.down('Control');
  try {
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x+12,y,{steps:5});
    await page.mouse.move(b.x+b.width*.43,b.y+b.height*ratio,{steps:12});
    await page.mouse.move(b.x+b.width*.44,b.y+b.height*ratio,{steps:3});
    await page.mouse.up();
  } finally { if (ctrl) await page.keyboard.up('Control'); }
}

// 普通扩展页适合精确控制视口。另通过浏览器协议连接 Chrome 创建的真实侧栏。
export async function openReal({cdp,page,url},windowId) {
  const targets = async ()=>(await cdp.send('Target.getTargets')).targetInfos.filter(t=>t.type==='page' && t.url===url);
  const existing = new Set((await targets()).map(t=>t.targetId));
  await page.evaluate(windowId=>chrome.sidePanel.open({windowId}),windowId);
  let target;
  for(let attempt=0;attempt<50 && !target;attempt++) {
    target = (await targets()).find(t=>!existing.has(t.targetId));
    if(!target) await new Promise(resolve=>setTimeout(resolve,50));
  }
  assert.ok(target,'未打开原生侧栏');
  const {sessionId} = await cdp.send('Target.attachToTarget',{targetId:target.targetId,flatten:false});
  let serial=0;
  const execute=(method,params={})=>new Promise((resolve,reject)=>{
    const id = ++serial;
    const finish=()=>{cdp.off('Target.receivedMessageFromTarget',listen);clearTimeout(timer);};
    const listen=event=>{
      if(event.sessionId!==sessionId) return;
      const answer=JSON.parse(event.message);
      if(answer.id!==id) return;
      finish();
      if(answer.error) reject(new Error(answer.error.message));
      else resolve(answer.result);
    };
    const timer=setTimeout(()=>{finish();reject(new Error('侧栏响应超时'));},5000);
    cdp.on('Target.receivedMessageFromTarget',listen);
    cdp.send('Target.sendMessageToTarget',{sessionId,message:JSON.stringify({id,method,params})}).catch(reject);
  });
  const run=async expression=>{
    const r=await execute('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,userGesture:true});
    if(r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const shot=async name=>writeFile(new URL(name+'.png',base),Buffer.from((await execute('Page.captureScreenshot')).data,'base64'));
  for(let i=0;i<50;i++) {
    if (await run('!!document.body?.dataset.ready')) return {run,shot};
    await new Promise(r=>setTimeout(r,50));
  }
  throw new Error('侧栏脚本初始化超时');
}
