import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

// 从同一份矢量源生成 Chrome 清单需要的透明图标。
const path = name => new URL('../extension/icons/' + name, import.meta.url);
const svg = await readFile(path('marktree.svg'), 'utf8');
const browser = await chromium.launch({channel:'chromium'});
try {
  const page = await browser.newPage();
  await page.setContent('<style>body{margin:0}svg{display:block;width:100%;height:100%}</style>' + svg);
  for (const size of [16,24,32,48,64,128]) {
    await page.setViewportSize({width:size,height:size});
    await writeFile(path('marktree-' + size + '.png'), await page.screenshot({omitBackground:true}));
  }
} finally {
  await browser.close();
}
