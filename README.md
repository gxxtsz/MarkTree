<p align="center">
  <img src="extension/icons/marktree-128.png" width="76" height="76" alt="MarkTree 图标">
</p>

<h1 align="center">MarkTree · 树形书签管理器</h1>

<p align="center">
  <a href="https://github.com/gxxtsz/MarkTree/releases/latest"><img src="https://img.shields.io/badge/version-v1.0.0-265DDB" alt="版本 v1.0.0"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-16846A" alt="MIT 许可证"></a>
  <img src="https://img.shields.io/badge/Chrome-134%2B-47658E" alt="桌面 Chrome 134 及以上">
</p>

<p align="center">
  <a href="https://github.com/gxxtsz/MarkTree/releases/latest"><strong>下载最新版本</strong></a> ·
  <a href="docs/usage.md">使用手册</a> ·
  <a href="docs/development.md">开发指南</a> ·
  <a href="docs/validation.md">测试记录</a>
</p>

MarkTree 在 Chrome 侧边栏中显示原生书签树。阅读网页时，把鼠标移到目标文件夹，点一下右侧的加号就能收藏。整理书签时，可以并排展开多个目录，直接拖动书签调整位置。

<p align="center">
  <img src="docs/preview.png" width="360" alt="MarkTree 在 Chrome 侧边栏中展开 AI、学习笔记和软件开发目录">
</p>

## 安装

1. 在 [GitHub Releases](https://github.com/gxxtsz/MarkTree/releases/latest) 的 **Assets** 下下载 `MarkTree-1.0.0.zip`，解压到一个可以长期保留的文件夹。
2. 在 Chrome 地址栏打开 `chrome://extensions/`，开启「开发者模式」。
3. 点击「加载已解压的扩展程序」，选择直接包含 `manifest.json` 的文件夹。
4. 在工具栏的扩展菜单中固定 MarkTree，点击图标打开侧边栏。

使用 Git 克隆的项目或 GitHub 自动提供的 **Source code** 压缩包时，选择仓库内的 [extension](extension/) 目录即可，无需 Node.js 或编译。

支持桌面 Chrome 134 及以上版本。可在「设置 → 外观 → 侧边栏」中选择左侧或右侧。Chrome 的垂直标签栏和扩展侧边栏各占一列，MarkTree 无法嵌入原生标签栏下方。

## 日常使用

| 想做什么 | 操作 |
| --- | --- |
| 只查看工作书签 | 右键文件夹选择「以此为根目录」。常用目录可以固定到顶部，分别记住展开状态和滚动位置 |
| 收藏当前网页 | 点击目标文件夹右侧的加号。若该目录已有相同网址，可直接定位 |
| 批量整理 | 用 Ctrl 或 Shift 多选。拖到目录中间移入，拖到行间排序，按住 Ctrl 拖动复制 |
| 查找书签 | 搜索标题、网址或文件夹。结果保留目录层级，右键可回到原始位置 |
| 打开书签 | 单击优先复用当前窗口的同址标签页，中键在后台打开。可在设置中更改单击方式 |
| 撤销操作 | 点击顶部撤销按钮或按 Ctrl + Z。在当前浏览器会话中，所有窗口共用最近 50 步操作记录 |

**在 MarkTree 中修改或删除书签会直接影响 Chrome 原生书签。** 开启浏览器同步后，修改可能同步到其他设备。删除非空目录或批量删除前，面板会列出受影响的书签和文件夹数量。浏览器重启或扩展重载后，撤销历史会清空。

网页打开、新建网址和外部链接拖入支持 HTTP 和 HTTPS。面板支持浅色、深色和跟随系统三种外观。

## 快捷键

焦点位于侧边栏时使用。输入框保留文本编辑快捷键。

| 按键 | 功能 |
| --- | --- |
| Ctrl + F | 搜索当前目录 |
| Alt + Enter | 收藏当前网页至所选目录 |
| F2 / Delete | 编辑或删除 |
| Ctrl + C / X / V | 复制、剪切、粘贴 |
| Ctrl + A / Z | 全选可见项、撤销上一步 |
| ↑ ↓ ← → / Enter / Esc | 树形导航、打开、取消 |

更多操作见 [使用手册](docs/usage.md)。

## 权限与隐私

MarkTree 不向网页注入脚本，不申请全站访问权限，不向自建服务器上传书签或标签页信息。书签由 Chrome 管理，插件将偏好保存在本地，撤销快照和内部剪贴板使用会话存储。

| 权限 | 用途 |
| --- | --- |
| `bookmarks` | 读写书签并接收原生书签管理器和其他窗口的更新 |
| `sidePanel` | 在浏览器侧边栏显示书签树 |
| `storage` | 保存固定目录、界面偏好、临时剪贴板和撤销历史 |
| `tabs` | 读取当前网页的标题与网址，查找当前窗口中已打开的同址标签页 |
| `favicon` | 显示 Chrome 缓存的网站图标 |

## 开发与测试

扩展使用 Manifest V3、原生 JavaScript、HTML 和 CSS，运行时无第三方依赖。开发和测试需要 Node.js 22 及以上版本、npm 和桌面 Chrome。推荐在 Windows 下运行。

```sh
git clone https://github.com/gxxtsz/MarkTree.git
cd MarkTree
npm ci
npm test
npm run pack
```

自动化测试使用独立浏览器配置和临时书签。打包结果保存在 `dist/`。浏览器选择、图标导出及打包工具要求见 [开发指南](docs/development.md)。

## 许可证

本项目采用 [MIT 许可证](LICENSE)。Copyright © 2026 MarkTree contributors.
