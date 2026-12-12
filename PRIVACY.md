# Privacy Policy — HTTP Interceptor

English | [简体中文](#隐私政策--http-拦截器)

**Effective Date:** December 11, 2026

## 1. No Personal Data Collection
**HTTP Interceptor** runs **100% locally** inside your Chrome browser. We do **not** collect, store, transmit, share, or sell any personal information, browsing history, cookies, authentication credentials, or HTTP request/response payloads to any external server or third party.

## 2. Local-Only Storage
All user-configured interception rules, UI language preferences (`auto` / `zh-CN` / `en`), and local intercept diagnostic logs (up to the most recent 200 entries) are stored exclusively on your device via Chrome's `chrome.storage.local` API. Optional Cookie Protection snapshots (the name and value of cookies you explicitly protect, used to write them back when a site overwrites them), cookie block filters, and the most recent 50 protection/blocking events are also stored locally. Protected cookie values never leave your device and are never written to the event log. You may clear logs, remove protections or filters, or delete rules at any time from the extension Workbench, or remove all data completely by uninstalling the extension.

## 3. Permissions & Why They Are Needed
- **`declarativeNetRequest` & `declarativeNetRequestWithHostAccess`**: Used to apply your configured URL redirects, request/response header modifications, and query parameter transforms natively in the browser network layer.
- **`storage`**: Used solely to persist your local rules, preferences, and local diagnostic logs in `chrome.storage.local`.
- **`offscreen`**: Used to host the isolated extension sandbox iframe (`sandbox.html`) when you enable custom `onRequest` / `onResponse` JavaScript scripts.
- **`cookies`**: Used only by the optional Popup Cookie manager to read, create, edit, and delete cookies for the active tab through `chrome.cookies`, and by the optional Cookie Protection / Blocking guard (which listens to `chrome.cookies.onChanged` to restore protected cookies and remove cookies matching your local filters). All cookie data stays on your device and is never uploaded or transmitted.
- **`<all_urls>` (Host Permissions)**: Required because user-defined URL matching rules can target any domain or API endpoint you choose to debug or mock.

## 4. No Remote Code Execution
HTTP Interceptor does **not** fetch or execute any remote JavaScript or WebAssembly. Any custom `onRequest` / `onResponse` scripts are authored locally by you and executed exclusively inside Chrome's isolated MV3 sandbox page (`sandbox.html`, `origin: "null"`).

## 5. Contact
For questions or privacy inquiries, please open an issue in the project repository:
https://github.com/yqy7/chrome-http-interceptor

---

# 隐私政策 — HTTP 拦截器

[English](#privacy-policy--http-interceptor) | 简体中文

**生效日期：** 2026 年 12 月 11 日

## 1. 不收集任何个人数据
**HTTP 拦截器（HTTP Interceptor）** 完全在您的本地 Chrome 浏览器中运行。我们**不会**收集、存储、上传、分享或出售任何个人身份信息、浏览历史、Cookie、鉴权凭据或任何 HTTP 请求/响应内容至任何外部服务器或第三方。

## 2. 仅本地存储
您配置的所有拦截规则、界面语言偏好（`跟随浏览器` / `简体中文` / `English`）以及本地拦截诊断日志（最多保留最近 200 条）均仅保存在您本机浏览器的 `chrome.storage.local` 中。可选的 Cookie 保护快照（您主动保护的 Cookie 名称与值，用于在网站改写时回写）、Cookie 屏蔽过滤器以及最近 50 条保护/屏蔽事件同样仅保存在本地。受保护的 Cookie 值不会离开本机，也不会被写入事件日志。您可以随时在工作台清空日志、取消保护、删除过滤器或规则，或通过卸载扩展彻底清除所有本地数据。

## 3. 权限用途说明
- **`declarativeNetRequest` 与 `declarativeNetRequestWithHostAccess`**：用于在浏览器原生网络层执行您配置的 URL 重定向、请求头/响应头修改及 Query 参数变换。
- **`storage`**：仅用于在 `chrome.storage.local` 中持久化您的本地规则配置、语言设置及本地诊断日志。
- **`offscreen`**：仅在您启用自定义 `onRequest` / `onResponse` 脚本时，用于在后台托管隔离的扩展沙箱页面（`sandbox.html`）。
- **`cookies`**：仅用于 Popup 中可选的 Cookie 管理视图，通过 `chrome.cookies` 读取、新建、编辑和删除当前标签页的 Cookie；以及可选的 Cookie 保护 / 屏蔽守卫（监听 `chrome.cookies.onChanged`，回写受保护的 Cookie、删除命中本地过滤器的 Cookie）。所有 Cookie 数据仅保留在本机，绝不上传或外传。
- **`<all_urls>`（主机权限）**：由于用户自定义的 URL 匹配规则需要支持任意联调域名或 API 接口，因此需要声明通配主机权限；扩展仅在命中您主动启用且匹配的规则时才会对请求生效。

## 4. 不加载或执行任何远程代码
HTTP 拦截器**不会**从远程服务器拉取或执行任何 JavaScript 或 WebAssembly 代码。所有自定义 `onRequest` / `onResponse` 脚本均由您在本地编写，并仅在 Chrome 隔离的 MV3 沙箱页面（`sandbox.html`，`origin: "null"`）中安全执行。

## 5. 联系方式
如对本隐私政策有任何疑问，欢迎在项目仓库提交 Issue：
https://github.com/yqy7/chrome-http-interceptor
