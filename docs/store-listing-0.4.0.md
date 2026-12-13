# Chrome Web Store 0.4.0 更新说明草稿

> **仅草稿，未提交商店。** Draft only — not submitted to the Chrome Web Store.

以下中英文内容可直接复制到 Chrome Web Store 后台的 **「更新说明 / What's new」**。建议从各语言中挑选 3–6 条，按后台字数限制取舍。

## 中文（更新说明）

- 新增 Cookie 管理器：在 Popup 中查看、搜索、编辑、新建、删除 Cookie，支持 iframe 来源切换、分区 Cookie（CHIPS）与 EditThisCookie 兼容的 JSON / Netscape 导入导出。
- 新增 Cookie 保护与屏蔽：锁定 Cookie 防止网站改写，或按域名 / 名称 / 值创建屏蔽过滤器，并在 Options「防护」页统一管理。
- DevTools 面板增强：Cookie 对账标签、请求与存储差异诊断、资源预览与保存、复制 cURL、字段级复制，以及带 manifest.json 的资源批量 ZIP 导出。
- 新增请求屏蔽（DNR Block），可在 DevTools 中一键屏蔽 URL；拦截日志支持导出 JSON。
- 规则支持拖拽排序，删除规则与清空日志均增加二次确认；修复分区 Cookie 处理与多处交互细节。

## English (What's new)

- New Cookie manager: view, search, edit, create, and delete cookies from the Popup, switch between page and iframe origins, handle partitioned cookies (CHIPS), and import/export EditThisCookie-compatible JSON or Netscape files.
- New Cookie Protection & Blocking: lock a cookie against site overwrites or create block filters by domain, name, or value, all managed from the Options Guard view.
- DevTools upgrades: Cookie Check reconciliation, request-vs-store diagnostics, response/image preview and save, copy cURL, per-field copy, and batch ZIP export of captured assets with a manifest.json.
- Added request blocking (DNR Block) with one-click Block URL in DevTools, plus JSON export for intercept logs.
- Drag-to-reorder rules, two-step confirmations for rule deletion and log clearing, faster partitioned-cookie handling, and numerous interaction fixes.

## 权限变更说明（供审核备注）

**中文：** 本版新增 `cookies` 权限，仅用于在用户本机读取、创建、编辑和删除 Cookie，以支撑 Popup Cookie 管理器、DevTools Cookie 对账以及 Cookie 保护 / 屏蔽功能。扩展不会读取与当前操作无关的 Cookie，不会将 Cookie 数据上传、同步或分享给任何服务器或第三方；受保护的 Cookie 值仅保存在本地 `chrome.storage.local`，且不会写入事件日志。除此之外，权限清单与上一版保持一致，未新增 `webRequest`、`webRequestBlocking` 或 `debugger`。

**English:** This release adds the `cookies` permission solely to read, create, edit, and delete cookies locally on the user's device, enabling the Popup Cookie manager, DevTools Cookie Check, and Cookie Protection / Blocking. The extension does not read cookies unrelated to the user's current action and never uploads, syncs, or shares cookie data with any server or third party. Protected cookie values stay in local `chrome.storage.local` and are never written to the event log. No other permissions changed: the extension still does not request `webRequest`, `webRequestBlocking`, or `debugger`.

## 商店截图建议（0.4.0）

Chrome Web Store 每套最多 **5 张**截图。新增 Popup Cookie 管理器与 DevTools Cookie 对账后，建议的 5 张组合如下：

| 顺序 | 中文文件 | 英文文件 | 画面内容 |
| --- | --- | --- | --- |
| 1 | `cws-zh-1-editor.png` | `cws-en-1-editor.png` | 规则工作台与 URL 替换预览（核心能力） |
| 2 | `cws-zh-2-script.png` | `cws-en-2-script.png` | 自定义脚本编辑器与在线试运行 |
| 3 | `cws-zh-6-cookie.png` | `cws-en-6-cookie.png` | Popup Cookie 管理器（iframe 来源、保护 / 屏蔽、CHIPS 分区） |
| 4 | `cws-zh-7-cookie-check.png` | `cws-en-7-cookie-check.png` | DevTools Cookie 对账（一致 / 已变更 / 应发未发） |
| 5 | `cws-zh-5-devtools.png` | `cws-en-5-devtools.png` | DevTools 网络监听与请求详情 |

即保留 `editor / script / devtools / cookie / cookie-check`，让出 `3-logs` 与旧的 `4-popup`（Popup 规则视图的信息已由规则工作台与 Cookie 视图覆盖）。旧文件仍保留在 `.output/cws-assets/` 中，未删除。

新增商店截图（1280×800）：
- `.output/cws-assets/cws-zh-6-cookie.png`
- `.output/cws-assets/cws-en-6-cookie.png`
- `.output/cws-assets/cws-zh-7-cookie-check.png`
- `.output/cws-assets/cws-en-7-cookie-check.png`

README 插图（已入库）：
- `docs/screenshots/zh/cookie-manager.png`、`docs/screenshots/zh/devtools-cookie-check.png`
- `docs/screenshots/en/cookie-manager.png`、`docs/screenshots/en/devtools-cookie-check.png`

