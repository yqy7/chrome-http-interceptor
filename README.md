# Chrome HTTP Interceptor

English | [简体中文](./README.zh-CN.md)

[![Chrome Web Store](https://img.shields.io/badge/Chrome%20Web%20Store-Install-4285F4?logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/http-interceptor/ppjealfmgbiomceohibiifklffhfmkkp)

A Manifest V3 Chrome extension for intercepting, modifying, mocking, and debugging HTTP traffic — with declarative URL matching rules, custom scripts, a full cookie manager, and a DevTools network panel.

> **Chrome Web Store:** [Install HTTP Interceptor](https://chromewebstore.google.com/detail/http-interceptor/ppjealfmgbiomceohibiifklffhfmkkp)

## Screenshots

### Toolbar Popup
Quickly toggle global interception, switch languages, enable/disable individual rules, drag rules to reorder them, delete a rule with a confirmation in both the Popup and the Workbench, and jump to the Workbench or Intercept Logs (with warning badge). **Note:** this screenshot predates 0.4.0 — the Popup now also has a **Cookie** view (see **Cookie Manager (Popup)** below), and its header shortcut opens the Workbench (or the Cookie Guard view while the Cookie tab is active).

<img src="./docs/screenshots/en/popup.png" alt="Toolbar Popup" width="390" />

### Cookie Manager (Popup)
Manage the current page's and any cross-site iframe's cookies from the Popup's **Cookies** view — switch the source origin, search, create / edit / delete, reveal or copy values, and import / export EditThisCookie-compatible JSON or Netscape files. Badges mark `HttpOnly` / `Secure` / `SameSite`, CHIPS partitions, and **Protected / Blocked** state.

![Cookie Manager](./docs/screenshots/en/cookie-manager.png)

### Rule Workbench — URL Matching, Resource Types & URL Rewrite Preview
Configure `exact` / `contains` / `wildcard` / `regex` patterns, HTTP methods, `Resource Types (empty = all)`, and test live URL matching with real-time URL rewrite / redirect target previews (for example, forwarding production APIs to `localhost:3000` or replacing `/api/v1/(.*)` with `/api/v2/\1`).

![Rule Workbench & URL Rewrite Preview](./docs/screenshots/en/rule-editor-redirect.png)

### Custom JS Scripts (Offscreen + Sandboxed Iframe)
Write `async/await` `onRequest` / `onResponse` scripts with configurable priority, execution order, templates, and a built-in dry-run tester powered by the real Offscreen + Sandbox runner.

![Custom Script Editor & Dry-Run Tester](./docs/screenshots/en/script-editor.png)

### Intercept Logs & Diagnostics
Inspect recent `fetch` / `XHR` interceptions and browser-restricted diagnostics—including clear warnings when `fetch(..., { mode: "no-cors" })` returns an `opaque` response. Export the current filtered logs as a JSON file containing metadata, applied actions, and textual diagnostics (binary content is never embedded).

![Intercept Logs & Diagnostics](./docs/screenshots/en/intercept-logs.png)

### DevTools Network Monitor (`HTTP Interceptor`)
Inspect live HTTP/HTTPS requests directly inside Chrome DevTools (matching Chrome's Light/Dark theme automatically), see matched interception rules at a glance, and click **Edit / Remove / Redirect / Mock / Create Rule** on any header, query param, payload, or response to jump to the Workbench with a prefilled unsaved rule draft. A third **Cookie Check** tab reconciles the cookies a selected request actually sent against the current cookie store, flags `match` / `stale` / `missing` / `extra` entries with likely reasons (SameSite, Secure, Path, CHIPS partition), and lists the inspected page's cookies with search, refresh, copy, edit, and delete.

![DevTools Network Monitor](./docs/screenshots/en/devtools-network.png)

### DevTools Cookie Check
The **Cookie Check** tab reconciles the cookies a selected request actually sent against the cookies currently stored for the same URL, flagging **Match**, **Changed (stale)**, **Expected but missing (missing)** and **No longer stored (extra)** entries with likely reasons such as SameSite, Secure, Path, and CHIPS partition; the page cookie table on the right supports source switching, search, refresh, copy, edit, and delete.

![DevTools Cookie Check](./docs/screenshots/en/devtools-cookie-check.png)

## Features

- **1. URL Matching & Filtering**
  - Pattern modes: `exact`, `contains`, `wildcard` (`*`), and `regex`.
  - HTTP method filtering: `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `HEAD`, `OPTIONS`.
  - **Resource Types** filtering (`empty = all`): `xmlhttprequest`, `main_frame`, `sub_frame`, `script`, `stylesheet`, `image`, `font`, `media`, `websocket`, `ping`, `object`, `other`.
  - Instant URL + Method + Resource Type match tester with rewritten-URL preview and loop detection.
- **2. Request Stage**
  - **Request Headers**: `set`, `append`, or `remove` headers (including browser-restricted headers such as `Origin`, `Referer`, `User-Agent`, and `Cookie`) via `chrome.declarativeNetRequest`.
  - **Query Parameters**: `set` or `remove` URL query parameters via `chrome.declarativeNetRequest`.
  - **Request Body**: `replace`, `json-merge` (deep merge), and `json-path` (`set` / `remove` with dot paths and array indices) via Main World `fetch` / `XMLHttpRequest` hooks.
  - **URL Rewrite / Redirect**: Native MV3 URL rewriting supporting full target URL replacement (`url`), host/port/path replacement (`transform`, e.g. forwarding a domain to `localhost:3000` while keeping path and query), and regex replacement (`\1`, `\2`).
  - **Request Blocking (`DNR Block`)**: Drop matching requests natively at the browser network layer (`action: { type: 'block' }`) without hitting the server, with one-click **Block URL** from the DevTools panel.
  - **Custom Request Scripts**: `async/await` `onRequest` hooks executed in an isolated MV3 sandboxed iframe (`sandbox.html`) hosted by an Offscreen document, with CodeMirror 6, configurable priority/execution order, timeout protection, `console` capture, and a dry-run tester. No inline `<script>` injection or `eval`, so strict page CSPs are unaffected.
- **3. Response Stage**
  - **Status & Headers**: Modify status code, status text, and response headers.
  - **Response Body**: Full replacement, JSON deep merge, or JSONPath patching.
  - **Short-Circuit Mock & Delay**: Return mocked responses directly without hitting the network, with optional simulated latency (ms).
  - **Custom Response Scripts**: `onResponse` hooks share the same Offscreen + sandboxed-iframe engine, can short-circuit a response dynamically, and run in the configured order relative to declarative modifications.
- **4. Intercept Logs**
  - Isolated ring buffer (up to 200 entries) recording matched rules and applied actions for Main World `fetch` / `XHR` traffic.
  - Browser-restricted diagnostics: `no-cors` opaque responses (`opaque-no-cors`), invalid JSON payloads (`invalid-json-body`), and unsupported binary/streaming bodies (`unsupported-body-type`).
  - **Export as JSON**: Export the current filtered view as a self-contained document (`schemaVersion`, export timestamp, extension version, per-entry actions/status/diagnostics); textual bodies are truncated at 32 KiB with a `truncated` flag and binary content is never embedded.
  - Clearing logs requires a two-step confirmation showing the current entry count.
- **5. DevTools Panel (`HTTP Interceptor`)**
  - Live `chrome.devtools.network` monitor with URL/method/status search, resource-type filters, Preserve log, matched-rule badges, and a manual `Auto (DevTools)` / `Light` / `Dark` theme switcher.
  - One-click **Edit / Remove / Redirect / Mock / Create Rule** on headers, query params, payload, and response, prefilling an unsaved rule draft in the Workbench.
  - **Resource Preview & Save**: Preview PNG/JPG/WebP/GIF/ICO/SVG images with dimensions and an SVG source toggle; **Copy URL**, **Copy cURL**, and **Save Response** from any request.
  - **Per-Field Copy Menu**: Every header and query-parameter row can copy just the value or the full `Name: Value` line, with a transient **Copied** state and a manual-selection fallback when the clipboard is blocked.
  - **Batch Asset Export (ZIP)**: Browse captured images, JSON, scripts, stylesheets, and fonts, select multiple entries, and export them as a locally built `.zip` with zero extra permissions. Every archive contains a root `manifest.json` with each file's path, URL, method, status, MIME type, size, and matched-rule metadata.
  - **Cookie Check Tab**: Reconcile the selected request's `Cookie` header against `chrome.cookies.getAll` for the same URL, labeling each cookie **Match**, **Changed (stale)**, **Expected but missing (missing)** (with SameSite / Secure / Path / CHIPS reasons), or **No longer stored (extra)**. Cookies rewritten by a rule carry a **Modified by rule** badge that opens that rule; a searchable page-cookie table supports refresh, copy, edit (preserving `partitionKey`), and confirmed delete. A **Source** picker scopes the table to the inspected page or any iframe origin and follows the selected request's frame until changed manually.
- **6. Cookie Management (Popup Cookie view, `cookies` permission)**
  - List cookies sent with the active page (name, value, domain, path, expiry, `HttpOnly` / `Secure` / `SameSite`) with instant search, long-value expand/collapse, per-value show/hide, and value copy.
  - Create, edit, and delete cookies (deletion requires confirmation); partitioned cookies (CHIPS) show their top-level site and preserve `partitionKey` on edit, rename, import, and delete.
  - **Source picker**: Switch between the top-level page and every distinct iframe origin reported by the frame content script; same-origin iframes are merged, iframe entries carry an **iframe** badge, and cross-site frames get an extra **Cross-site** badge. Search, copy, edit, delete, import, and export all follow the selected source.
  - **EditThisCookie-compatible import/export**: Export as JSON or Netscape text; import from `.json` / `.txt` or pasted text with format auto-detection and a preview before writing. Batch actions can copy the filtered list as a `Cookie:` header, JSON, or a ready-to-run `curl -b '...'` command.
  - **Bulk delete**: Remove the whole site or only the filtered results, behind a confirmation that shows the count.
  - **Cookie Protection & Blocking (Options → Guard, `#cookies`)**: Protect a cookie from site overwrites with the lock button — the extension snapshots its value and attributes locally and writes them back when the site changes or deletes the cookie. The ban button creates a block filter by domain, domain + name, or domain + value (values longer than 64 characters are truncated), and matching cookies are removed right after they are written. The Guard view manages protection snapshots (masked values), filters with AND conditions and regex validation, per-filter hit counts, and the 20 most recent restore/block events. All data stays in `chrome.storage.local`; values are never uploaded or written to the event log.
- **7. Everyday Usability**
  - Global enable/disable switch, per-rule toggles, and JSON config import/export.
  - **Drag-to-Reorder**: Drag the `⋮⋮` handle with a blue insertion line; reordering works inside search-filtered views by mapping visible rows back to real `config.rules` indices, persists to `chrome.storage.local`, and rebuilds DNR rules with `priority = 10000 - index`. `↑` / `↓` buttons remain as a keyboard/accessibility fallback.
  - **Safe Deletion & Clearing**: Rule deletion (Popup and Workbench) and intercept-log clearing use themed two-step confirmations; `Esc`, **Cancel**, and backdrop clicks cancel.
  - **Unified Themes**: `Auto` / `Light` / `Dark` synced across Options, Popup, and DevTools in real time.
  - **Bilingual UI**: Simplified Chinese and English with browser-language auto-detection and instant switching.
  - **Popup Header Shortcut**: Jump straight to the Workbench, or to the Cookie Guard view (`options.html#cookies`) while the Cookie tab is active.

## Permissions

| Permission | Why it is needed |
| --- | --- |
| `declarativeNetRequest`, `declarativeNetRequestWithHostAccess` | Apply URL rewrites, request blocking, and request/response header and query-parameter transforms natively in the browser network layer. |
| `storage` | Persist rules, UI preferences, intercept logs, and cookie protection snapshots/filters/events in `chrome.storage.local`. |
| `offscreen` | Host the isolated `sandbox.html` iframe used to run custom `onRequest` / `onResponse` scripts. |
| `cookies` | **New in 0.4.0.** Read, create, edit, and delete cookies locally for the Popup Cookie manager, the DevTools Cookie Check tab, and the Cookie Protection / Blocking guard. Cookie data never leaves your device and is never uploaded. |
| `<all_urls>` (host permission) | User-defined rules can target any domain or API endpoint. |

The extension does **not** request `webRequest`, `webRequestBlocking`, or `debugger`. When upgrading from 0.3.0, Chrome will ask you to re-approve the extension once because the `cookies` permission is newly added to the manifest.

## DevTools Network Monitor

1. **Open**: Press `F12` (or `Cmd+Option+I` on macOS) to open Chrome DevTools and switch to the **`HTTP Interceptor`** panel.
2. **Monitor Controls**: Toggle **Recording / Paused**, **Clear** captured requests, enable **Preserve log** across page navigations, filter by URL / method / status code or resource type (`All`, `Fetch/XHR`, `Doc`, `JS`, `CSS`, `Img`, `Other`), and spot **Matched Rules** badges directly in the request list.
3. **One-Click Prefilled Rule Workflow**: Select any request to inspect **Headers**, **Payload** (Query Params & Request Body), and **Response** (lazy-loaded via `getContent`). Click **Create Rule**, **Rewrite URL**, **Mock Response**, **Edit Status**, or the per-row **Edit / Remove** buttons next to any header or query parameter — the extension opens the Options Workbench (`options.html`) in an unsaved new-rule draft prefilled with the URL pattern, HTTP method, resource type, and target modification so you can review and save it with one click. Each header and query-parameter row also has a **Copy** menu for copying only the value or the complete `Name: Value` line.
4. **Unified Light / Dark Theme**: Switch between `Auto`, `Light`, and `Dark` in either the Options Workbench or the DevTools panel—the setting persists in `chrome.storage.local` and updates **Options, Popup, and DevTools** in real time (`Auto` follows Chrome DevTools theme in DevTools and system `prefers-color-scheme` in Options/Popup).
5. **Developer Resource Preview & Export**: In the Requests detail bar, quickly **Copy URL**, **Copy cURL**, or **Save Response**; preview PNG/JPG/WebP/GIF/ICO/SVG images directly in the **Response** tab (with pixel dimensions and SVG Preview/Source toggle); or switch to the **Assets** view to browse captured images, JSON, scripts, stylesheets, and fonts with checkboxes and batch export selected assets as a `.zip` archive (built locally with zero extra permissions). Every assets ZIP contains a root `manifest.json` describing each file's path, URL, method, status, MIME type, size, and matched rule metadata, so the archive is self-describing.
6. **Cookie Check Tab — Request ↔ Cookie Store Reconciliation**: Switch to **Cookie Check** to compare the selected request's `Cookie` request header with the cookies currently stored for the same URL. Each cookie is labeled **Match**, **Changed (stale)**, **Expected but missing (missing)** — highlighted in amber with likely causes such as `Secure`, `SameSite`, `Path`, or a CHIPS partition mismatch — or **No longer stored (extra)**. Cookies whose header is modified by a matching rule also carry a **Modified by rule** badge; click the rule name to open that rule in the Workbench. The page-cookie table below always lists cookies for the inspected page with search, refresh, copy value, edit (preserving `partitionKey`), and confirmed deletion. Use the **Source** picker above the table to inspect a cross-origin iframe's cookies instead of the top page; selecting a request in the Requests tab auto-switches the source to that request's frame origin (highlighted) until you change it manually.

## Architecture

The extension uses a **dual-layer hybrid interception architecture** tailored for Manifest V3:

1. **Network Layer (`chrome.declarativeNetRequest`)** — `src/core/dnr/` & `src/entrypoints/background.ts`
   - Handles request headers, response headers, and query parameter transforms natively before requests leave the browser.
   - Automatically splits rules that modify both headers and query params into separate DNR rules with distinct positive integer IDs.
   - Skips `shortCircuitMock` rules since mocked responses are fulfilled directly in the Main World without hitting the network.
2. **Main World Hook Layer (`window.fetch` & `XMLHttpRequest`)** — `src/core/hook/` & `src/entrypoints/hook.content.ts`
   - Injected at `document_start` in `world: "MAIN"` alongside an Isolated World bridge (`src/entrypoints/bridge.content.ts`).
   - Handles request body modification, response body/status modification, short-circuit mocking, and simulated delay, with a short initial handshake window to reduce `document_start` race conditions.

## Project Structure

```text
public/
├── _locales/
│   ├── en/messages.json          # Chrome native English extension metadata
│   └── zh_CN/messages.json       # Chrome native Simplified Chinese extension metadata
└── icon/                         # Extension icons (16, 32, 48, 128 PNG)
src/
├── types/rule.ts                 # Core TypeScript rule & config models
├── i18n/                         # Strongly-typed zh-CN / en dictionaries & React hook
├── core/
│   ├── matcher/                  # URL & method matching engine
│   ├── body/                     # Body transformation (replace / json-merge / json-path)
│   ├── cookies/                  # Cookie manager, DevTools reconciliation, protection + blocking guard
│   ├── frames/                   # Frame-origin enumeration helpers for the cookie source picker
│   ├── dnr/                      # Rule -> declarativeNetRequest compiler
│   ├── rules/                    # Pure rule list operations (reorder / remove)
│   ├── storage/                  # chrome.storage.local persistence & import/export
│   └── hook/                     # Main World fetch/XHR interception engine
├── hooks/
│   ├── useInterceptorConfig.ts   # React config state & storage sync hook
│   └── useDragSort.ts            # Shared native HTML5 drag-to-reorder hook
├── components/                   # Shared React UI components
└── entrypoints/
    ├── background.ts             # Service Worker: DNR sync & badge updates
    ├── bridge.content.ts         # Isolated World -> Main World config bridge
    ├── frames.content.ts         # All-frames URL reporter for cookie source switching
    ├── hook.content.ts           # Main World fetch/XHR interceptor
    ├── popup/                    # Toolbar popup (global switch & quick rule toggles)
    └── options/                  # Full React rule workbench (opens in dedicated tab)
tests/
└── unit/                         # Vitest unit tests (matcher, body, dnr, hook, i18n)
```

## Development & Build

### Prerequisites

- Node.js >= 20
- pnpm >= 9

### Commands

```bash
# Install dependencies
pnpm install

# Start development mode (watch & rebuild)
pnpm dev

# Run TypeScript type check
pnpm typecheck

# Run Vitest unit tests
pnpm test

# Build production MV3 extension
pnpm build
```

## Installation

### Option 1: Install from Chrome Web Store (Recommended)

1. Visit the [HTTP Interceptor page on Chrome Web Store](https://chromewebstore.google.com/detail/http-interceptor/ppjealfmgbiomceohibiifklffhfmkkp).
2. Click **Add to Chrome** to install.
3. Pin **HTTP Interceptor** to the Chrome toolbar to use the Popup, or click **Manage Rules** to open the full Workbench in a dedicated tab.

### Option 2: Load Unpacked from Source (Development)

1. Run `pnpm build`.
2. Open `chrome://extensions` in Google Chrome.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select:
   ```text
   .output/chrome-mv3
   ```
5. Pin **HTTP Interceptor** to the Chrome toolbar to use the Popup, or click **Manage Rules** to open the full Workbench in a dedicated tab.

## Known MV3 Boundaries

- **`no-cors` / Opaque Responses**: Per browser security rules, `fetch(..., { mode: 'no-cors' })` returns an opaque response whose body cannot be read or rewritten by Main World JavaScript; such responses pass through untouched.
- **Non-JS Resource Requests**: Static assets (`<img>`, `<script>`, `<link>`, page navigations) bypass `fetch`/`XHR` hooks and are processed only by the `declarativeNetRequest` layer (headers and query parameters can still be modified; response body rewriting for static assets is not performed without `chrome.debugger`).
- **DNR Regex Syntax**: Regex rules compiled to `declarativeNetRequest` must follow Chrome's RE2 syntax (no lookahead/lookbehind or backreferences).
- **Cookie Protection / Blocking Post-Write Window**: MV3 cannot veto a cookie write (`webRequestBlocking` is unavailable), so protection and blocking react to `chrome.cookies.onChanged` after the fact. This leaves a millisecond-scale window in which the site's value may briefly be visible; the extension ignores its own writes for 1.5 seconds and retries the same cookie at most 3 times per 5 seconds to avoid an endless write/restore loop. Under aggressive site rewrites a cookie can hit the 3-action cap until the 5-second window expires.

## License

This project is open source under the [MIT License](./LICENSE).

Copyright (c) 2026 yqy7
