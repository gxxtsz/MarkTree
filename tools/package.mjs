import {execFileSync} from 'node:child_process';
import {readFileSync,mkdirSync,readdirSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';

const base = fileURLToPath(new URL('../',import.meta.url));
const extension = join(base,'extension');
const dist = join(base,'dist');
const manifest = JSON.parse(readFileSync(join(extension,'manifest.json'),'utf8'));
const {version} = JSON.parse(readFileSync(join(base,'package.json'),'utf8'));
assert.equal(manifest.version,version);
mkdirSync(dist,{recursive:true});

// 显式收集发布文件，排除依赖、临时配置、调试截图和上次生成的安装包。
function files(root,items) {
  return items.flatMap(path => statSync(join(root,path)).isFile() ? [path] :
    files(root,readdirSync(join(root,path)).sort().filter(n=>!n.startsWith('.')).map(n=>path+'/'+n)));
}
function pack(root,paths,suffix='') {
  const zip = join(dist,'MarkTree-'+version+suffix+'.zip');
  const command = process.platform === 'win32' ? 'tar.exe':'bsdtar';
  // 两种归档都复用仓库根目录的许可证，扩展目录无需保留副本。
  execFileSync(command,['-a','-cf',zip,...paths,'-C',base,'LICENSE'],{cwd:root});
  const listing = execFileSync(command,['-tf',zip],{encoding:'utf8'}).trim().split(/\r?\n/);
  assert.deepEqual(listing.sort(),[...paths,'LICENSE'].sort());
  for (const entry of listing) {
    const packed = execFileSync(command,['-xOf',zip,entry]);
    const source = join(entry === 'LICENSE' ? base : root,entry);
    assert.ok(packed.equals(readFileSync(source)),entry+' 校验失败');
  }
  console.log('已逐项校验 '+listing.length+' 个文件  '+zip);
}
const runtime = files(extension,['manifest.json','sidepanel.html','background.js','scripts','styles','icons']);
for (const path of [manifest.background.service_worker,manifest.side_panel.default_path,...Object.values(manifest.icons)]) {
  assert.ok(runtime.includes(path),'清单引用缺少文件 '+path);
}
pack(extension,runtime);
pack(base,['.gitignore','package.json','package-lock.json','README.md',...runtime.map(n=>'extension/'+n),...files(base,['tests','tools','docs'])],'-source');
