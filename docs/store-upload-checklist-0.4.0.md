# Chrome Web Store 上传清单 · v0.4.0

> 状态：**待主人手动上传**（本文件仅清单，未提交商店）

## 1. 安装包

| 项目 | 值 |
| :--- | :--- |
| 文件 | `.output/chrome-http-interceptor-0.4.0-chrome.zip` |
| 大小 | 392,701 字节（383.5 KB），31 个文件，解压 1.27 MB |
| manifest version | `0.4.0` |
| permissions | `declarativeNetRequest`、`declarativeNetRequestWithHostAccess`、`storage`、`offscreen`、`cookies` |
| host_permissions | `<all_urls>` |
| 图标 | 16 / 32 / 48 / 128 齐全 |
| 残留检查 | 无 `.map` / `.DS_Store` / `node_modules` |

**是否需要重新打包**：不需要。zip 基于 `8137c36`（0.4.0 release 提交）构建；其后的 `9b8c45e`、`bc8e1e0`、`9ae10e4`、`a741430` 仅改动 `README*.md`、`docs/**`，**不进入扩展包**。已用当前 HEAD 重新 `pnpm build && pnpm zip` 复核，产物内容与其一致。

## 2. 截图（严格按此顺序，1280×800 PNG）

目录：`.output/cws-assets/`（中文）/ 同目录英文对应文件

| 顺序 | 中文文件 | 英文文件 | 建议说明文字 |
| :-- | :--- | :--- | :--- |
| 1 | `cws-zh-1-editor.png` | `cws-en-1-editor.png` | 规则工作台：URL 匹配、资源类型过滤、URL 替换预览 |
| 2 | `cws-zh-2-script.png` | `cws-en-2-script.png` | 自定义请求/响应脚本（沙箱执行 + 在线试运行） |
| 3 | `cws-zh-5-devtools.png` | `cws-en-5-devtools.png` | DevTools 网络面板：请求详情、字段编辑/替换/Mock |
| 4 | `cws-zh-4-popup.png` | `cws-en-4-popup.png` | Popup 主界面（规则与 Cookie 双视图，**0.4.0 新 UI**） |
| 5 | `cws-zh-6-cookie.png` | `cws-en-6-cookie.png` | Cookie 管理器（**0.4.0 新增**：来源切换、保护/屏蔽、CHIPS） |

> 旧图 `cws-*-3-logs.png` 本版不上传（保留在磁盘）。商店上限 5 张。

## 3. 更新说明 / What's new（可直接粘贴）

### 中文

```
v0.4.0 新增 Cookie 管理与网络调试增强：

• Cookie 管理器：在 Popup 中查看、搜索、编辑、新建、删除 Cookie，支持 iframe 来源切换、分区 Cookie（CHIPS），并可导入/导出 EditThisCookie 兼容的 JSON / Netscape 文件。
• Cookie 保护与屏蔽：锁定 Cookie 防止网站改写，或按域名 / 名称 / 值创建屏蔽过滤器，在管理页「防护」中统一管理。
• DevTools 增强：新增 Cookie 对账标签（对比请求实际发送与当前存储，标出已变更、应发未发及原因），支持资源预览、复制 cURL、字段级复制与带清单的 ZIP 导出。
• 请求屏蔽（DNR Block）：在网络层直接阻断匹配请求，DevTools 中可一键「屏蔽此 URL」；拦截日志支持导出 JSON。
• 体验优化：规则支持拖拽排序，删除规则与清空日志均有二次确认，Popup 标题栏可直达管理页，界面细节与光标行为统一。

注意：本版新增 cookies 权限，升级后 Chrome 会提示重新授权一次。
```

### English

```
v0.4.0 adds a cookie manager and deeper network debugging:

• Cookie manager: view, search, edit, create and delete cookies from the Popup, switch between page and iframe origins, handle partitioned cookies (CHIPS), and import/export EditThisCookie-compatible JSON or Netscape files.
• Cookie protection & blocking: lock a cookie against site overwrites, or block cookies by domain, name or value — all managed from the Options Guard view.
• DevTools upgrades: a new Cookie Check tab reconciling cookies a request actually sent against the store (with stale / expected-but-missing diagnostics), plus asset preview, copy cURL, per-field copy and ZIP export with a manifest.
• Request blocking (DNR Block): drop matching requests at the network layer, with one-click Block URL in DevTools; intercept logs can now be exported as JSON.
• UX polish: drag-to-reorder rules, two-step confirmations for rule deletion and log clearing, a manager shortcut in the Popup header, and unified cursors and layout details.

Note: this release adds the `cookies` permission — Chrome asks existing users to re-approve once after updating.
```

## 4. 权限变更说明（填写到审核备注 / Justification）

**中文**

```
本版新增 cookies 权限，仅用于在用户本机读取、创建、编辑、删除 Cookie，以支撑 Popup Cookie 管理器、Cookie 保护 / 屏蔽以及 DevTools 的 Cookie 对账功能。扩展不会读取与当前操作无关的 Cookie，不会将任何 Cookie 数据上传、同步或分享给服务器或第三方；受保护 Cookie 的值仅保存在本地 chrome.storage.local，且不会写入事件日志。除 cookies 外，权限清单与上一版完全一致，未新增 webRequest、webRequestBlocking 或 debugger。
```

**English**

```
This release adds the cookies permission solely to read, create, edit and delete cookies locally on the user's device, enabling the Popup cookie manager, cookie protection/blocking, and the DevTools Cookie Check view. The extension does not read cookies unrelated to the user's current action and never uploads, syncs or shares cookie data with any server or third party. Protected cookie values live only in local chrome.storage.local and are never written to the event log. No other permissions changed: the extension still does not request webRequest, webRequestBlocking or debugger.
```

## 5. 上传时的关键勾选项

- **不要勾选**「仅规则更新 / Only rule updates」——本次含代码与权限变更，勾了会被自动校验打回；
- 版本号应为 **0.4.0**（与 zip 内 manifest 一致，无需手填）；
- 若后台提示「权限新增」，选择继续提交，并按上一节填写用途说明。

## 6. 提交后

- 审核期间商店仍为旧版本；用户升级到 0.4.0 时会**重新授权一次** `cookies`（预期行为）。
- GitHub 侧已完成：`v0.4.0` tag + Release（附 zip）→ https://github.com/yqy7/chrome-http-interceptor/releases/tag/v0.4.0
- 过审后建议：在 README 顶部补一行商店版本号，并按需补拍 Cookie 相关帮助文档。
