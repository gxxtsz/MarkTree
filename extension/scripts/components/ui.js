// 所有图形均为本地矢量路径，网页标题和链接只写入文本节点。
const paths = {
  undo:'M9 5 4 10 9 15 M4 10h10a6 6 0 0 1 0 12h-3',
  settings:'M10 3h4l.7 2.3 2 .9L19 5l2 3.5-1.6 1.8v3.4l1.6 1.8-2 3.5-2.3-1.2-2 .9L14 21h-4l-.7-2.3-2-.9L5 19l-2-3.5 1.6-1.8v-3.4L3 8.5 5 5l2.3 1.2 2-.9ZM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  plus:'M5 12h14M12 5v14',close:'m6 6 12 12M6 18 18 6',
  search:'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0ZM15.5 15.5 21 21',
  right:'m9 6 6 6-6 6',down:'m6 9 6 6 6-6',
  expand:'M7 9l5-5 5 5M7 15l5 5 5-5',collapse:'M7 4l5 5 5-5M7 20l5-5 5 5',
  more:'M5 12h.01M12 12h.01M19 12h.01',
  folder:'M2.5 7V5.5a2 2 0 0 1 2-2H9l2.5 3h8a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2Z',
  open:'M3 17.5v-12a2 2 0 0 1 2-2h4l2.5 3H19a2 2 0 0 1 2 2v1.5M3 18l2.5-8h17l-2.2 8.5a2 2 0 0 1-2 1.5H5a2 2 0 0 1-2-2Z',
  folderPlus:'M11 20H4.5a2 2 0 0 1-2-2V5.5a2 2 0 0 1 2-2H9l2.5 3h8a2 2 0 0 1 2 2V11M18 14v8M14 18h8',
  starPlus:'m11.5 3 2.9 6 6.1.8-3 3M11.5 3 8.6 9l-6.1.8 4.6 4.5-1.1 6.1 5.5-3 1.5.8M18.5 15v7M15 18.5h7',
  bookmark:'M6 4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-4-6 4Z',
  globe:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M3 12h18M12 3c-5 4-5 14 0 18 5-4 5-14 0-18Z',
  pin:'M14 3l7 7-3 1-4 5v4L4 10h4l5-4ZM9 15l-6 6',
  unpin:'M3 3l18 18M9 15l-6 6M9 10H4l10 10v-4l1-1M12 7l1-1 1-3 7 7-3 1-1 1',
  edit:'m15 5 3-3 4 4-3 3M15 5 4 16l-1 5 5-1L19 9Zm0 0 4 4',
  trash:'M3 6h18M6 6l1 15h10l1-15M9 6V3h6v3M10 10v7M14 10v7',
  copy:'M9 8h11v13H9zM15 5V3H4v13h2',
  cut:'M9 6a3 3 0 1 1-6 0 3 3 0 1 1 6 0Zm0 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM8.5 7.5 21 20M8.5 16.5 21 4',
  paste:'M8 5H5v16h14V5h-3M8 3h8v4H8zM9 12h6M9 16h4',
  launch:'M14 3h7v7M21 3 10 14M10 5H4v15h15v-6',
  locate:'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0ZM12 2v4M12 18v4M2 12h4M18 12h4M12 11v2',
  link:'M10 13a4 4 0 0 0 6 0l4-4a4.2 4.2 0 0 0-6-6l-2 2M14 11a4 4 0 0 0-6 0l-4 4a4.2 4.2 0 0 0 6 6l2-2',
  check:'m4 12 5 5L20 6', lock:'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3'
};
export const $ = selector => document.querySelector(selector);
export function el(tag,cls='',text='') {
  const item = document.createElement(tag);
  if (cls) item.className = cls;
  if (text) item.textContent = text;
  return item;
}

const icons = new Map();
export function icon(name) {
  if (!icons.has(name)) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns,'svg');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('class','ico i-'+name);
    svg.setAttribute('aria-hidden','true');
    const path = document.createElementNS(ns,'path');
    path.setAttribute('d',paths[name]);
    svg.append(path);
    icons.set(name,svg);
  }
  return icons.get(name).cloneNode(true);
}

export function action(name,label) {
  const b = el('button');
  b.type = 'button';
  b.title = label;
  b.setAttribute('aria-label',label);
  b.append(icon(name));
  return b;
}

export function setupIcons() {
  document.querySelectorAll('[data-icon]').forEach(item => {
    item.append(icon(item.dataset.icon));
    if (item.title) item.setAttribute('aria-label',item.title);
  });
}

export function highlight(target,text,term) {
  const index = term ? text.toLowerCase().indexOf(term.toLowerCase()) : -1;
  if (index < 0) target.textContent = text;
  else target.append(text.slice(0,index),el('mark','',text.slice(index,index+term.length)),text.slice(index+term.length));
}

export function report(error) {
  toast(error.message || String(error),null,null,true);
}
export function safely(fn) {
  return (...args) => {
    try { Promise.resolve(fn(...args)).catch(report); }
    catch (err) { report(err); }
  };
}
let timer;
export function toast(message,label,callback,error=false) {
  const box = $('#toast');
  clearTimeout(timer);
  box.replaceChildren(el('span','',message));
  box.classList.toggle('error',error);
  const close = () => { box.hidden = true; };
  if (label) {
    const button = el('button','toast-action',label);
    button.onclick = safely(() => { close(); return callback(); });
    box.append(button);
  }
  const x = action('close','关闭提示');
  x.onclick = close;
  box.append(x);
  box.hidden = false;
  timer = setTimeout(close,error ? 7000 : 4000);
}

export function dismiss() {
  $('#menu').hidden = true;
}

export function menu(anchor,items) {
  const panel = $('#menu');
  const rect = anchor instanceof Element ? anchor.getBoundingClientRect() : null;
  const x = rect ? rect.left : anchor.clientX;
  const y = rect ? rect.bottom+3 : anchor.clientY;
  panel.replaceChildren();
  for (const item of items.filter(Boolean)) {
    if (item === '-') {
      if (panel.lastChild?.tagName === 'BUTTON') panel.append(el('hr'));
      continue;
    }
    const [name,label,go,keys,disabled] = item;
    const button = el('button',name === 'trash' ? 'danger-text' : '');
    button.setAttribute('role','menuitem');
    button.append(icon(name),el('span','',label));
    if (keys) button.append(el('kbd','',keys));
    button.disabled = !!disabled;
    button.onclick = safely(() => {
      dismiss();
      $('#tree').focus({preventScroll:true});
      return go();
    });
    panel.append(button);
  }
  panel.hidden = false;
  panel.style.left = Math.max(5,Math.min(x,innerWidth-panel.offsetWidth-5)) + 'px';
  panel.style.top = Math.max(5,Math.min(y,innerHeight-panel.offsetHeight-5)) + 'px';
  panel.scrollTop = 0;
  panel.querySelector('button:enabled')?.focus({preventScroll:true});
  panel.onkeydown = e => {
    const choices = [...panel.querySelectorAll('button:enabled')];
    const index = choices.indexOf(document.activeElement);
    if (e.key === 'Escape') {
      dismiss();
      $('#tree').focus({preventScroll:true});
    } else if (['ArrowDown','ArrowUp'].includes(e.key)) {
      choices[(index + (e.key === 'ArrowDown' ? 1 : -1)+choices.length)%choices.length]?.focus();
    } else if (e.key === 'Tab') dismiss();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
}
document.addEventListener('pointerdown',e => { if (!e.target.closest('#menu')) dismiss(); });
window.addEventListener('blur',dismiss);
window.addEventListener('resize',dismiss);

// 共用原生模态框，关闭后由浏览器恢复焦点。
export function modal(title,items=[],submit='确定',danger=false,validate) {
  const dialog = $('#dialog');
  const form = el('form');
  const heading = el('h2','',title);
  heading.id = 'dialog-title';
  form.append(heading,...items);
  const error = el('div','form-error');
  const buttons = el('div','buttons');
  const cancel = el('button','secondary','取消');
  cancel.type = 'button';
  cancel.onclick = () => dialog.close();
  const save = el('button',danger ? 'destructive':'primary',submit);
  save.type = 'submit';
  buttons.append(cancel,save);
  form.append(error,buttons);
  dialog.replaceChildren(form);
  return new Promise(resolve => {
    let accepted = false;
    dialog.onclose = () => resolve(accepted);
    form.onsubmit = e => {
      e.preventDefault();
      const issue = validate?.();
      if (issue) { error.textContent = issue; return; }
      accepted = true;
      dialog.close();
    };
    dialog.showModal();
    const first = form.querySelector('input,select');
    if (first) { first.focus(); first.select?.(); }
    else (danger ? cancel : save).focus();
  });
}

export function field(label,value,options) {
  const group = el('label','field',label);
  const input = el(options ? 'select':'input');
  if (options) for (const [id,text] of options) input.add(new Option(text,id));
  input.value = value;
  group.append(input);
  return [group,input];
}
