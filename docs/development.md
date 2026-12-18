# 开发与打包

## 目录和依赖

- `extension/` 是独立可加载的 Manifest V3 扩展，所有运行资源随包分发。
- `tests/` 使用 Node.js 内置测试运行器和 Playwright，直接调用临时浏览器中的扩展接口。
- `tools/` 包含图标导出及 ZIP 打包脚本。
- `output/playwright/` 保存自动化生成的检查截图。`dist/` 保存安装包及源码包。

推荐 Windows、Node.js 22.17 或更新版本、npm 和桌面 Chrome。开发依赖已锁定版本。项目根目录下可使用以下 PowerShell 命令。

```powershell
npm.cmd ci
npm.cmd run test:unit
npm.cmd run test:chrome
npm.cmd test
npm.cmd run pack
```

测试默认优先选择 Windows 的标准安装路径下的 Chrome。若需要使用 Playwright 管理的 Chromium，可按以下方式运行。

```powershell
npx.cmd playwright install chromium
$env:MARKTREE_BROWSER = 'chromium'
npm.cmd test
Remove-Item Env:MARKTREE_BROWSER
```

测试通过独立的临时配置和调试通道加载扩展，避免修改日常浏览器。网络示例使用测试域名。端到端测试需要支持通过浏览器协议载入本地扩展的较新浏览器。扩展声明的最低版本只针对运行本体。

设置环境变量 `MARKTREE_EXTENSION` 为解压后含有清单的绝对目录，可对发行包运行同一套测试。测试结束后移除该变量。

## 运行结构

1. 后台服务工作线程启用工具栏按钮。面板读取原生书签树，通过 `folderType` 和 `syncing` 识别书签栏，同一类型有多份时可以区分账号与本机。
2. 面板索引维护父子关系。浏览器书签变更事件驱动局部更新，在导入结束或索引失效时重新读取。搜索单独计算祖先路径，普通展开状态保持独立。
3. 视图每行高 28px，按滚动位置和上下缓冲范围渲染，复用仍在视口中的节点。缩进默认每级 16px，过深时限制总宽度，保留标题和操作按钮空间。
4. 面板将变更意图发送给后台。后台串行处理窗口请求，按最新原生树校验目标、选区和权限。拖动以目标父目录与后继节点定位，避免同目录向下移动时发生偏移。
5. 每个写操作记录逆向步骤，批量操作共用一条撤销记录。删除先保存子树快照，失败按相反顺序尝试回滚。撤销前核对子节点次序、相关条目内容和归属。恢复删除节点时同步替换旧 ID，修正固定入口和先前历史中的引用。

Chrome 书签接口没有跨多次调用的原子事务。浏览器进程中止或其他程序持续并发修改时，无法保证回滚总能成功。若回滚失败，面板提示检查并重新加载原生树。

## 权限与存储

| 权限 | 用途 |
|---|---|
| `bookmarks` | 读写真实书签并监听其他窗口的变更 |
| `sidePanel` | 显示跨标签页的独立侧边栏 |
| `storage` | 保存本机偏好、视图状态、撤销和临时剪贴板 |
| `tabs` | 读取所在窗口中网页的标题、已提交或正在加载的网址，复用标签页 |
| `favicon` | 通过扩展本地接口显示 Chrome 缓存的图标 |

不注入网站脚本，不申请全站访问权限，不向自建服务发送浏览数据。原生书签由 Chrome 管理。设置、固定节点 ID 和视图保存在 `storage.local`。撤销记录、删除快照和内部剪贴板保存在 `storage.session`，其中可能包含标题和网址。

## 修改和发布

修改运行代码后，在 Chrome 扩展管理页重新加载即可。修改矢量图标后执行 `npm.cmd run icons`，此命令使用 Playwright 的 Chromium 导出透明 PNG。按需先执行 `npx.cmd playwright install chromium`。

更新版本时同步调整清单、包描述和锁文件。执行 `npm.cmd run pack`，脚本在 Windows 上调用系统自带的 tar.exe。其他系统需要 bsdtar。脚本会检查清单和版本，并将归档中每个文件与源文件逐字节比较。两个包的根目录均包含 `LICENSE`。安装包的根目录直接包含清单，源码包附带开发资料和测试。

在 GitHub 发布带 `v` 前缀的版本标签时，仅上传 `MarkTree-版本号.zip` 安装包。GitHub 自动提供对应提交的源码归档。
