# Chrome HTTP 拦截器

[English](./README.md) | 简体中文

[![Chrome 应用商店](https://img.shields.io/badge/Chrome%20%E5%BA%94%E7%94%A8%E5%95%86%E5%BA%97-%E7%AB%8B%E5%8D%B3%E5%AE%89%E8%A3%85-4285F4?logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/http-interceptor/ppjealfmgbiomceohibiifklffhfmkkp)

一个基于 Manifest V3 的 Chrome 浏览器扩展，支持拦截、修改、Mock 与调试 HTTP 流量 —— 提供声明式 URL 匹配规则、自定义脚本、完整的 Cookie 管理器与 DevTools 网络面板。

> **Chrome 应用商店直达安装：** [HTTP Interceptor（Chrome Web Store）](https://chromewebstore.google.com/detail/http-interceptor/ppjealfmgbiomceohibiifklffhfmkkp)

## 界面预览

### 工具栏弹窗（Popup）
一键启停全局拦截、切换中英文界面、快速开关单条规则、拖拽调整规则顺序、Popup 与工作台删除规则时均有二次确认，并支持直达「管理规则」与带警告计数徽标的「日志」视图。**说明：** 该截图拍摄于 0.4.0 之前 —— Popup 现已新增 **Cookie** 视图，详见下方「Cookie 管理器（Popup）」；标题栏快捷入口会打开工作台（Cookie 视图激活时则直达 Cookie 防护页）。

<img src="./docs/screenshots/zh/popup.png" alt="工具栏弹窗" width="390" />

### Cookie 管理器（Popup）
在 Popup 的 **Cookie** 视图中查看当前页面与跨站 iframe 的 Cookie，支持来源切换、搜索、新建 / 编辑 / 删除、显示 / 隐藏与复制值，以及兼容 EditThisCookie 的 JSON / Netscape 导入导出；`HttpOnly` / `Secure` / `SameSite`、CHIPS 分区与「已保护 / 已屏蔽」状态均有徽标标注。

![Cookie 管理器](./docs/screenshots/zh/cookie-manager.png)

### 规则工作台：URL 匹配、资源类型过滤与 URL 替换预览
支持 `exact` / `contains` / `wildcard` / `regex` 匹配、HTTP 方法过滤、`Resource Types（留空 = 全部）` 过滤，以及即时 URL 匹配测试与**替换后 URL 实时预览**（如将线上域名转发到 `localhost:3000` 或将 `/api/v1/(.*)` 替换为 `/api/v2/\1`）。

![规则工作台与 URL 替换预览](./docs/screenshots/zh/rule-editor-redirect.png)

### 自定义脚本编辑器（Offscreen + Sandboxed Iframe）
支持编写 `async/await` `onRequest` / `onResponse` 脚本，可配置优先级与相对声明式执行时机，并提供快捷模板与基于真实 Offscreen + 沙箱的在线试运行。

![自定义脚本编辑器与在线试运行](./docs/screenshots/zh/script-editor.png)

### 拦截日志与受限诊断
实时展示近期 `fetch` / `XHR` 拦截记录，并对 `fetch(..., { mode: "no-cors" })` 返回 `opaque` 响应等浏览器受限跳过场景给出醒目诊断卡片。支持将当前筛选结果导出为 JSON 文件，包含时间戳、命中规则、生效动作与文本诊断信息（绝不内嵌二进制内容）。

![拦截日志与诊断视图](./docs/screenshots/zh/intercept-logs.png)

### DevTools 网络监听面板（`HTTP Interceptor`）
在 Chrome DevTools 中实时捕获页面 HTTP/HTTPS 请求（自动适配 Chrome 浅色/深色主题），直观展示已命中规则标记；可在任意请求头、响应头、Query 参数、请求体或响应体旁一键点击**修改 / 移除 / 重定向 / Mock / 创建规则**，自动跳转至 Options 工作台并预填新建规则草稿。第三个 **Cookie 对账** 标签可将选中请求实际发送的 Cookie 与当前 Cookie 存储并排对账，标记 `match` / `stale` / `missing` / `extra` 状态并给出 SameSite、Secure、Path、CHIPS 分区等可能原因；同时列出被调试页面的 Cookie，支持搜索、刷新、复制、编辑与删除。

![DevTools 网络监听面板](./docs/screenshots/zh/devtools-network.png)

### DevTools Cookie 对账
在 DevTools 面板的 **Cookie 对账** 标签中，将选中请求实际发送的 Cookie 与同一 URL 下当前存储的 Cookie 并排比对，逐条标记 **一致**、**已变更 (stale)**、**应发未发 (missing)** 与 **已不存在 (extra)**，并为缺失项给出 SameSite、Secure、Path、CHIPS 分区等原因；右侧页面 Cookie 表格支持来源切换、搜索、刷新、复制、编辑与删除。

![DevTools Cookie 对账](./docs/screenshots/zh/devtools-cookie-check.png)

## 功能特性

- **1. URL 匹配与过滤**
  - 匹配模式：`exact`（精确）、`contains`（包含）、`wildcard`（`*` 通配符）、`regex`（正则）。
  - HTTP 方法过滤：`GET`、`POST`、`PUT`、`PATCH`、`DELETE`、`HEAD`、`OPTIONS`。
  - **资源类型（Resource Types）** 过滤（留空 = 全部）：`xmlhttprequest`、`main_frame`、`sub_frame`、`script`、`stylesheet`、`image`、`font`、`media`、`websocket`、`ping`、`object`、`other`。
  - 即时 URL + Method + Resource Type 匹配测试器，附带替换后 URL 预览与潜在循环检测。
- **2. 请求阶段**
  - **请求头**：通过 `chrome.declarativeNetRequest` 增、改、删（`set` / `append` / `remove`），支持修改 `Origin`、`Referer`、`User-Agent`、`Cookie` 等浏览器受限请求头。
  - **Query 参数**：通过 `chrome.declarativeNetRequest` 自动新增、覆盖或移除 URL 查询参数。
  - **请求体**：通过 Main World `fetch` / `XMLHttpRequest` Hook 支持全文替换（`replace`）、JSON 深合并（`json-merge`）及 JSONPath 局部补丁（`json-path`，支持点分路径与数组下标）。
  - **URL 替换 / 重定向**：基于 DNR 原生实现完整 URL 替换（`url`）、域名 / 端口 / 路径替换（`transform`，如将线上域名转发到 `localhost:3000` 并保留路径与参数）及正则替换（`\1`、`\2`）。
  - **请求屏蔽（DNR Block）**：在浏览器网络层直接阻断并丢弃匹配请求（`action: { type: 'block' }`），不发往服务器，并支持在 DevTools 面板一键 **屏蔽此 URL**。
  - **自定义请求脚本**：`async/await` `onRequest` 钩子在 Offscreen 文档托管的独立 MV3 沙箱 iframe（`sandbox.html`）中执行，内置 CodeMirror 6、优先级 / 执行顺序、超时保护、`console` 捕获与在线试运行；不注入内联 `<script>`、不执行 `eval`，兼容严格 CSP 页面。
- **3. 响应阶段**
  - **状态码与响应头**：修改 HTTP 状态码、状态文本及响应头。
  - **响应体**：支持全文替换、JSON 深合并或 JSONPath 局部改写。
  - **短路 Mock 与延迟模拟**：不发送真实网络请求即可直接返回自定义响应，并支持配置模拟延迟（毫秒）。
  - **自定义响应脚本**：`onResponse` 钩子复用同一套 Offscreen + 沙箱执行引擎，可动态短路响应，并按配置时机相对于声明式修改执行。
- **4. 拦截日志**
  - 独立存储的环形队列（最多 200 条），记录 Main World `fetch` / `XHR` 流量命中的规则与生效动作。
  - 浏览器受限诊断：`no-cors` / Opaque 响应（`opaque-no-cors`）、JSON 解析失败（`invalid-json-body`）、不支持改写的二进制 / 流式请求体（`unsupported-body-type`）。
  - **导出 JSON**：将当前筛选结果导出为自包含文档（含 `schemaVersion`、导出时间、扩展版本、每条生效动作 / 状态码 / 诊断信息）；文本体超过 32 KiB 时截断并标记 `truncated`，二进制内容绝不内嵌。
  - 清空日志需二次确认，确认层会显示当前日志总条数。
- **5. DevTools 面板（`HTTP Interceptor`）**
  - 基于 `chrome.devtools.network` 的实时网络监听，支持按 URL / 方法 / 状态码搜索、资源类型筛选、Preserve log、命中规则标记，以及 `跟随 DevTools` / `浅色` / `深色` 手动主题切换。
  - 在请求头、响应头、Query 参数、请求体或响应体旁一键 **修改 / 移除 / 重定向 / Mock / 创建规则**，自动跳转工作台并预填未保存的规则草稿。
  - **资源预览与保存**：直接预览 PNG/JPG/WebP/GIF/ICO/SVG 图片（显示像素尺寸与 SVG 源码切换）；任意请求均可 **复制 URL**、**复制 cURL** 与 **保存响应**。
  - **字段级复制菜单**：每个请求头与 Query 参数行都可只复制值或复制完整的 `Name: Value` 一行，复制成功后短暂显示「已复制」；剪贴板被拦截时提示手动选择文本。
  - **资源批量导出 ZIP**：按图片 / JSON / 脚本 / 样式 / 字体浏览已捕获资源，多选后导出为本地构建的 `.zip`（零新增权限）；压缩包根目录始终附带 `manifest.json`，记录每个文件的路径、URL、方法、状态码、MIME、大小与命中规则信息。
  - **Cookie 对账标签**：把选中请求的 `Cookie` 请求头与同一 URL 下 `chrome.cookies.getAll` 的结果对账，逐项标记 **一致**、**已变更 (stale)**、**应发未发 (missing)**（附 SameSite / Secure / Path / CHIPS 分区等原因）或 **已不存在 (extra)**；被规则改写的条目带 **被规则改写** 徽标并可打开对应规则；下方页面 Cookie 表格支持搜索、刷新、复制值、编辑（保留 `partitionKey`）与二次确认删除，**来源** 下拉可在被调试页面与任一 iframe origin 间切换，并跟随选中请求所属 frame 自动切换（手动选择后停止跟随）。
- **6. Cookie 管理（Popup Cookie 视图，`cookies` 权限）**
  - 查看当前页面携带的 Cookie（名称、值、域名、路径、过期时间、`HttpOnly` / `Secure` / `SameSite`），支持即时搜索、超长值展开 / 折叠、逐值显示 / 隐藏与复制值。
  - 新建、编辑、删除 Cookie（删除需二次确认）；分区 Cookie（CHIPS）会显示其顶层站点，并在编辑、重命名、导入和删除时保留 `partitionKey`。
  - **来源切换**：在主页面与扩展 frame content script 上报的各个 iframe origin 之间切换；同源 iframe 合并为一项，iframe 项带 **iframe** 徽标，跨站 frame 额外带 **跨站** 徽标。搜索、复制、编辑、删除、导入导出均作用于当前来源。
  - **兼容 EditThisCookie 的导入导出**：可导出 JSON / Netscape 文本，也可从 `.json` / `.txt` 或粘贴文本导入（自动识别格式，写入前显示预览）。批量操作可将筛选结果复制为 `Cookie:` 请求头、JSON 或可直接执行的 `curl -b '...'` 命令。
  - **批量删除**：可删除整个站点或仅删除筛选结果，确认层会显示条数。
  - **Cookie 保护与屏蔽（Options → 防护，`#cookies`）**：点击锁按钮保护某个 Cookie，扩展在本地保存其值与属性快照，并在网站改写或删除后回写恢复；点击禁止按钮可按「域名」「域名 + 名称」「域名 + 值」创建屏蔽过滤器（值超过 64 字符会截断），命中的 Cookie 在写入后立即删除。防护视图可管理保护快照（值默认打码）、带 AND 条件与正则校验的过滤器、过滤器命中次数，以及最近 20 条恢复 / 屏蔽事件。所有数据仅保存在 `chrome.storage.local`，Cookie 值不会上传，也不会写入事件日志。
- **7. 日常体验**
  - 全局拦截总开关、单条规则独立开关，以及配置 JSON 导入 / 导出。
  - **拖拽排序**：拖动每行左侧的 `⋮⋮` 手柄，以蓝色插入线预览落点；在搜索过滤视图中会按真实 `config.rules` 下标映射，不会打乱隐藏规则。排序结果写入 `chrome.storage.local` 并立即重建 DNR 规则（`priority = 10000 - index`），同时保留 `↑` / `↓` 按钮作为键盘与无障碍备用路径。
  - **安全删除与清空**：Popup 与工作台的规则删除、拦截日志清空均使用主题化二次确认；`Esc`、取消按钮或点击遮罩均可取消。
  - **统一主题**：`自动` / `浅色` / `深色` 在 Options、Popup 与 DevTools 三端实时联动。
  - **双语界面**：简体中文与英文，支持跟随浏览器语言自动适配与即时切换。
  - **Popup 标题栏快捷入口**：直达工作台；Cookie 视图激活时直达 Cookie 防护页（`options.html#cookies`）。

## 权限说明

| 权限 | 用途 |
| --- | --- |
| `declarativeNetRequest`、`declarativeNetRequestWithHostAccess` | 在浏览器网络层原生执行 URL 替换、请求屏蔽，以及请求 / 响应头与 Query 参数变换。 |
| `storage` | 在 `chrome.storage.local` 中保存规则、界面偏好、拦截日志，以及 Cookie 保护快照 / 过滤器 / 事件。 |
| `offscreen` | 托管用于运行自定义 `onRequest` / `onResponse` 脚本的独立 `sandbox.html` iframe。 |
| `cookies` | **0.4.0 新增。** 仅用于在本地为 Popup Cookie 管理器、DevTools Cookie 对账标签与 Cookie 保护 / 屏蔽功能读取、新建、编辑、删除 Cookie。Cookie 数据不会离开本机，也不会上传。 |
| `<all_urls>`（主机权限） | 用户自定义规则可以匹配任意域名或 API 端点。 |

扩展**不申请** `webRequest`、`webRequestBlocking` 或 `debugger`。从 0.3.0 升级时，由于 manifest 新增 `cookies` 权限，Chrome 会要求重新授权一次。

## DevTools 网络监听面板

1. **打开方式**：在任意网页按 `F12`（macOS 为 `Cmd+Option+I`）打开 Chrome 开发者工具，切换到 **`HTTP Interceptor`** 面板即可使用。
2. **监听与筛选控制**：支持**录制中 / 已暂停**切换、**清空**列表、**保留日志（Preserve log）**（页面刷新/跳转时不清空）、按 URL / 方法 / 状态码实时过滤、按资源类型胶囊筛选（`全部` / `Fetch/XHR` / `文档` / `JS` / `CSS` / `图片` / `其他`），并在请求列表与详情中直观高亮已命中的拦截规则。
3. **一键预填新建规则工作流**：点击左侧请求即可在右侧查看 **标头（Headers）**、**载荷（Payload）**（Query 参数与请求体）及 **响应（Response）**（选中时按需读取）。点击顶部的**创建规则 / 替换 URL / Mock 响应 / 修改状态码**，或任意请求头、响应头、Query 参数旁的**修改 / 移除**按钮，扩展会自动打开或聚焦 Options 工作台（`options.html`），并**仅预填到未保存的新建规则草稿状态**（绝不自动落盘），核对后点击保存即可生效。每个请求头、响应头与 Query 参数行还带有 **复制** 菜单，可只复制值或复制完整的 `Name: Value` 行。
4. **三端联动浅色 / 深色主题**：可在 Options 工作台或 DevTools 面板顶栏随时切换 `自动 / 浅色 / 深色`（`Auto / Light / Dark`），配置实时同步至 `chrome.storage.local`，**Options、Popup 与 DevTools 三个界面立即联动切换**（`自动`模式下 DevTools 优先跟随 Chrome DevTools 主题，Options/Popup 跟随系统 `prefers-color-scheme`）。
5. **资源预览与一键导出（零新增权限）**：在请求详情顶栏支持一键 **复制 URL**、**复制 cURL** 与 **保存响应**；在 **响应（Response）** Tab 中可直接渲染 PNG/JPG/WebP/GIF/ICO/SVG 图片预览（展示像素尺寸与 SVG 预览/源码切换）；切换到顶部 **资源预览（Assets）** 视图可按图片/JSON/脚本/样式/字体分类浏览已捕获资源，支持单文件保存与多选批量导出为标准 `.zip` 压缩包；压缩包根目录会自动附带 `manifest.json` 清单，记录每个文件的路径、URL、方法、状态码、MIME、大小与命中规则信息，使导出包自包含、可追溯。
6. **Cookie 对账标签 —— 请求 ↔ Cookie 存储对账**：切换到 **Cookie 对账** 标签，即可把选中请求的 `Cookie` 请求头与同一 URL 下当前存储的 Cookie 并排比较。每个 Cookie 会被标记为 **一致**、**已变更 (stale)**、**应发未发 (missing)**（以琥珀色高亮，并给出 `Secure`、`SameSite`、`Path`、CHIPS 分区不匹配等可能原因）或 **已不存在 (extra)**。若 `Cookie` 请求头被匹配规则改写，相关条目会额外显示 **被规则改写** 徽标，点击规则名即可在 Options 工作台打开该规则。下方页面 Cookie 表格始终展示被调试页面的 Cookie，支持搜索、刷新、复制值、编辑（保留 `partitionKey`）以及二次确认删除。用表格上方的 **来源** 下拉可以改为查看某个跨域 iframe 的 Cookie；在请求列表选中请求后，来源会自动切换到该请求所属 frame 的 origin 并高亮，手动切换后不再跟随，直到再次选中请求。

## 技术架构

插件针对 Chrome Manifest V3 的能力边界采用**双层协同混合拦截架构**：

1. **网络层（`chrome.declarativeNetRequest`）** — `src/core/dnr/` 与 `src/entrypoints/background.ts`
   - 在请求离开浏览器前于原生网络栈执行请求头、响应头和 Query 参数修改。
   - 当同一条业务规则同时包含 Header 与 Query 修改时，编译器会自动将其拆分为两条具有不同正整数 ID 的 DNR 规则。
   - 启用“短路 Mock”的规则不会生成多余的 DNR 规则，直接由 Main World 层合成响应返回。
2. **页面 Main World Hook 层（`window.fetch` & `XMLHttpRequest`）** — `src/core/hook/` 与 `src/entrypoints/hook.content.ts`
   - 在 `document_start` 时机以 `world: "MAIN"` 注入，配合 Isolated World 桥接脚本（`src/entrypoints/bridge.content.ts`）实时同步规则，开关规则无需刷新页面即可对后续请求生效。
   - 负责请求体修改、响应体/状态码改写、短路 Mock 与延迟模拟，并提供短暂的初始化握手等待窗口以缓解 `document_start` 首包竞态。

## 目录结构

```text
public/
├── _locales/
│   ├── en/messages.json          # Chrome 扩展原生英文名称与简介
│   └── zh_CN/messages.json       # Chrome 扩展原生简体中文名称与简介
└── icon/                         # 扩展图标（16 / 32 / 48 / 128 PNG）
src/
├── types/rule.ts                 # 核心 TypeScript 规则与配置数据模型
├── i18n/                         # 强类型中英文词典与 React i18n Hook
├── core/
│   ├── matcher/                  # URL 与 HTTP Method 匹配引擎
│   ├── body/                     # Body 改写引擎（replace / json-merge / json-path）
│   ├── cookies/                  # Cookie 管理 + DevTools 对账 + 保护/屏蔽守卫数据层（chrome.cookies）
│   ├── frames/                   # Cookie 来源切换所用的 frame origin 枚举工具
│   ├── dnr/                      # 业务规则 -> declarativeNetRequest 编译器
│   ├── rules/                    # 纯函数规则列表操作（拖拽重排 / 删除）
│   ├── storage/                  # chrome.storage.local 持久化与导入导出
│   └── hook/                     # Main World fetch / XHR 拦截引擎
├── hooks/
│   ├── useInterceptorConfig.ts   # React 配置状态与存储同步 Hook
│   └── useDragSort.ts            # 共享的原生 HTML5 拖拽排序 Hook
├── components/                   # 共享 React UI 组件
└── entrypoints/
    ├── background.ts             # Service Worker：同步 DNR 规则与图标徽章
    ├── bridge.content.ts         # Isolated World -> Main World 配置同步桥
    ├── frames.content.ts         # 全 frame URL 上报入口（用于 Cookie 来源切换）
    ├── hook.content.ts           # Main World fetch / XHR 拦截入口
    ├── popup/                    # 工具栏弹窗（全局开关与规则快捷启停）
    └── options/                  # 独立标签页 React 完整规则工作台
tests/
└── unit/                         # Vitest 单元测试（matcher / body / dnr / hook / i18n）
```

## 本地开发与构建

### 环境要求

- Node.js >= 20
- pnpm >= 9

### 常用命令

```bash
# 安装依赖
pnpm install

# 启动开发模式（监听变更并自动构建）
pnpm dev

# 运行 TypeScript 类型检查
pnpm typecheck

# 运行 Vitest 单元测试
pnpm test

# 构建生产版 MV3 扩展
pnpm build
```

## 安装与使用

### 方式一：从 Chrome 应用商店一键安装（推荐）

1. 打开 [Chrome 应用商店 — HTTP Interceptor](https://chromewebstore.google.com/detail/http-interceptor/ppjealfmgbiomceohibiifklffhfmkkp)。
2. 点击 **添加至 Chrome（Add to Chrome）** 即可完成安装。
3. 将 **HTTP 拦截器** 固定到浏览器工具栏即可通过 Popup 快速启停规则，或点击 **管理规则** 在独立标签页中打开完整工作台。

### 方式二：本地源码构建加载已解压扩展程序（开发模式）

1. 执行 `pnpm build` 生成构建产物。
2. 在 Chrome 地址栏打开 `chrome://extensions`。
3. 打开右上角的 **开发者模式（Developer mode）**。
4. 点击 **加载已解压的扩展程序（Load unpacked）**，选择目录：
   ```text
   .output/chrome-mv3
   ```
5. 将 **HTTP 拦截器** 固定到浏览器工具栏即可通过 Popup 快速启停规则，或点击 **管理规则** 在独立标签页中打开完整工作台。

## MV3 已知边界说明

- **`no-cors` / Opaque 响应**：受浏览器安全模型限制，`fetch(..., { mode: 'no-cors' })` 返回的 opaque 响应无法在页面 JS 中读取或替换响应体，将保持原样透传。
- **非 JS 发起的静态资源请求**：`<img>`、`<script>`、`<link>` 及页面导航请求不经过 `fetch`/`XHR` Hook，仅由 `declarativeNetRequest` 层处理（仍可修改请求头、响应头与 Query 参数；在未引入 `chrome.debugger` 的前提下不对静态资源改写响应体）。
- **DNR 正则语法限制**：编译至 `declarativeNetRequest` 的正则表达式需符合 Chrome RE2 语法（不支持零宽断言或反向引用）。
- **同步 XHR 无法等待沙箱**：`async=false` 的同步 XHR 无法异步等待沙箱脚本执行，将安全跳过并记录警告日志。
- **Cookie 保护 / 屏蔽的事后回写窗口**：Chrome MV3 无法在 Cookie 写入前拦截（`webRequestBlocking` 不可用），因此保护与屏蔽基于 `chrome.cookies.onChanged` 事后处理，存在毫秒级窗口，网站写入的值可能短暂可见。扩展会忽略自身写入 1.5 秒，并对同一 Cookie 每 5 秒最多执行 3 次恢复 / 删除，避免无限循环；若网站持续高频改写，Cookie 可能触达上限并等待下一个 5 秒窗口。

## 许可证

本项目基于 [MIT 许可证](./LICENSE) 开源。

Copyright (c) 2026 yqy7
