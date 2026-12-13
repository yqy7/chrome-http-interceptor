# Changelog / 更新日志

All notable changes to this project are documented in this file. The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/).

本文件记录项目的重要变更。格式遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [0.4.0] - 2026-12-13

### 新增 / Added

- **Cookie 管理器（`cookies` 权限）**：Popup 新增 Cookie 视图，支持查看、搜索、编辑、新建、删除、显示/隐藏与复制值，按主页面或 iframe 来源切换，兼容 EditThisCookie 的 JSON / Netscape 导入导出，支持批量删除、分区 Cookie（CHIPS），以及复制为 `Cookie:` 请求头 / JSON / cURL。  
  **Cookie manager (`cookies` permission)**: A new Popup Cookie view with view, search, edit, create, delete, show/hide and copy; source switching across the top page and iframe origins; EditThisCookie-compatible JSON / Netscape import and export; bulk delete; partitioned cookies (CHIPS); and copy as a `Cookie:` header, JSON, or cURL command.
- **Cookie 保护与屏蔽**：可在 Popup 用锁按钮保护 Cookie 防止网站改写，也可按域名 / 域名 + 名称 / 域名 + 值创建屏蔽过滤器；Options「防护」视图（`#cookies`）统一管理保护快照、过滤器命中次数与最近事件。  
  **Cookie protection and blocking**: Lock a cookie in the Popup to restore it after site overwrites, or create block filters by domain, domain + name, or domain + value. The Options Guard view (`#cookies`) manages snapshots, filter hit counts, and recent events.
- **DevTools 资源增强**：支持图片 / 响应预览、保存响应、复制 URL / cURL、字段级复制菜单，以及带根 `manifest.json` 的已捕获资源批量 ZIP 导出。  
  **DevTools asset improvements**: Image and response preview, save response, copy URL / cURL, per-field copy menus, and batch ZIP export of captured assets with a root `manifest.json`.
- **DevTools Cookie 对账标签**：对比请求实际发送的 Cookie 与当前存储，标记 `match` / `stale` / `missing` / `extra` 并给出 SameSite、Secure、Path、CHIPS 等原因；页面 Cookie 表格支持来源切换与编辑 / 删除。  
  **DevTools Cookie Check tab**: Reconcile the cookies a request actually sent against the cookie store with `match` / `stale` / `missing` / `extra` states and SameSite, Secure, Path, and CHIPS reasons; a page-cookie table supports source switching, editing, and deletion.
- **请求屏蔽（DNR Block）**：基于 `declarativeNetRequest` 在网络层直接阻断匹配请求，并在 DevTools 面板提供一键「屏蔽此 URL」。  
  **Request blocking (DNR Block)**: Drop matching requests at the network layer through `declarativeNetRequest`, with one-click Block URL in the DevTools panel.
- **规则拖拽排序**：工作台侧边栏与 Popup 均支持 `⋮⋮` 拖拽排序，搜索过滤视图下按真实规则下标映射，并保留 `↑` / `↓` 无障碍备用按钮。  
  **Drag-to-reorder rules**: Drag the `⋮⋮` handle in the Workbench sidebar and Popup, with correct index mapping inside filtered views and `↑` / `↓` buttons kept as an accessible fallback.
- **拦截日志导出 JSON**：可按当前筛选结果导出自包含 JSON，包含 schema 版本、扩展版本、命中动作与文本诊断（二进制内容不内嵌）。  
  **Intercept log JSON export**: Export the filtered log view as a self-contained JSON document with schema version, extension version, applied actions, and textual diagnostics (binary content is never embedded).
- **Popup 标题栏快捷入口**：标题栏可直接打开工作台；Cookie 视图激活时直达 Cookie 防护页。  
  **Popup header shortcut**: Open the Workbench from the Popup header, or jump straight to the Cookie Guard view while the Cookie tab is active.
- **MIT 许可证**：项目新增 [MIT License](./LICENSE)。  
  **MIT License**: Added the [MIT License](./LICENSE) to the project.

### 变更 / Changed

- 删除规则与清空拦截日志改为带名称 / 条数的二次确认，避免误操作。  
  Rule deletion and log clearing now use two-step confirmations showing the rule name or entry count.
- Popup Cookie 工具栏保持单行分组布局，字段提示改为紧凑的悬停帮助，并稳定滚动条槽位。  
  The Popup cookie toolbar stays on one grouped row, field hints became compact hover help, and the scrollbar gutter is stable.
- DevTools Cookie 区域改为并排布局，标签更名为「Cookie 对账」并支持分区折叠，同时修正帮助文案。  
  The DevTools cookie sections are now side by side, the tab is renamed Cookie Check with collapsible sections, and help copy was corrected.
- 所有可点击元素的鼠标指针统一为 `pointer`。  
  Unified the mouse cursor to `pointer` for all clickable elements.
- 更新扩展商店简介，覆盖 URL 替换、Mock、脚本、Cookie 管理与 DevTools 能力。  
  Updated the store description to cover URL rewrite, mocks, scripts, cookie management, and DevTools insights.

### 修复 / Fixed

- 正确处理分区 Cookie（CHIPS）的读取、编辑、导入、重命名与删除。  
  Correctly handle partitioned cookies (CHIPS) on read, edit, import, rename, and delete.
- Cookie 保存请求进行中按 `Esc` 不再意外关闭编辑表单。  
  Pressing `Esc` while a cookie save is in flight no longer closes the edit form.
- 修复 Popup Cookie 工具栏换行、字段提示溢出与 DevTools Cookie 帮助文案等问题。  
  Fixed Popup cookie toolbar wrapping, field-hint overflow, and DevTools cookie help copy.

### 权限 / Permissions

- 新增 `cookies` 权限，仅用于本地 Cookie 管理、DevTools 对账与保护 / 屏蔽，数据不会上传。升级时会要求重新授权一次。  
  Added the `cookies` permission, used only for local cookie management, DevTools reconciliation, and protection / blocking. No data is uploaded. Chrome asks for re-approval once when upgrading.

## [0.3.0] - 2026-12-13

### 新增 / Added

- 统一 `自动 / 浅色 / 深色` 主题，并在 Options、Popup 与 DevTools 三端实时联动。  
  Unified `Auto / Light / Dark` themes synced in real time across Options, Popup, and DevTools.
- 脚本编辑器接入 CodeMirror 6，为 JSON / JavaScript 提供语法高亮并统一浅色编辑体验。  
  Added CodeMirror 6 to the script editor with JSON / JavaScript syntax highlighting and a unified light editing theme.

### 变更 / Changed

- 刷新脚本编辑器截图与相关文档。  
  Refreshed the script editor screenshots and related documentation.

## [0.2.0] - 2026-12-13

### 新增 / Added

- 新增 DevTools 网络监听面板，支持命中规则标记与一键预填新建规则。  
  Added the DevTools network monitor panel with matched-rule badges and one-click prefilled rule creation.
- DevTools 面板支持跟随 Chrome DevTools 的浅色 / 深色主题。  
  The DevTools panel now follows Chrome DevTools Light / Dark theme.
- 新增 GitHub 仓库入口、Chrome 应用商店链接、统一品牌图标与隐私政策。  
  Added a GitHub repository link, Chrome Web Store link, unified brand icon, and privacy policy.

### 变更 / Changed

- 将「URL 重定向」相关文案统一为更准确的「URL 替换 / 重写」。  
  Clarified URL redirect wording as URL rewrite / replace across the UI and docs.
- 更新 DevTools 文档与截图至浅色主题。  
  Updated the DevTools documentation and screenshots to the light theme.

## [0.1.0] - 2026-12-11

### 新增 / Added

- 首个 Manifest V3 版本：URL 匹配规则、DNR 与 Main World Hook 双层拦截、请求 / 响应修改、短路 Mock、自定义脚本、拦截日志、配置导入导出与中英文界面。  
  Initial Manifest V3 release: URL matching rules, dual-layer DNR and Main World hook interception, request / response modification, short-circuit mocks, custom scripts, intercept logs, config import / export, and a bilingual UI.
