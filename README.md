# Chrome HTTP Interceptor

English | [简体中文](./README.zh-CN.md)

[![Chrome Web Store](https://img.shields.io/badge/Chrome%20Web%20Store-Install-4285F4?logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/http-interceptor/ppjealfmgbiomceohibiifklffhfmkkp)

A Manifest V3 Chrome extension for intercepting and modifying HTTP requests and responses using declarative URL matching rules.

> **Chrome Web Store:** [Install HTTP Interceptor](https://chromewebstore.google.com/detail/http-interceptor/ppjealfmgbiomceohibiifklffhfmkkp)

## Screenshots

### Toolbar Popup
Quickly toggle global interception, switch languages, enable/disable individual rules, drag rules to reorder them, delete a rule with a confirmation in both the Popup and the Workbench, and jump to the Workbench or Intercept Logs (with warning badge).

<img src="./docs/screenshots/en/popup.png" alt="Toolbar Popup" width="390" />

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

## Features

- **URL Matching & Filtering**: Supports `exact`, `contains`, `wildcard` (`*`), and `regex` patterns, HTTP method filtering (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `HEAD`, `OPTIONS`), **Resource Types (`empty = all`)** filtering (`xmlhttprequest`, `main_frame`, `sub_frame`, `script`, `stylesheet`, `image`, `font`, `media`, `websocket`, `ping`, `object`, `other`), and an instant URL + Method + Resource Type match tester.
- **Request Modification & Blocking**:
  - **Request Blocking (`DNR Block`)**: Drop matching requests natively at the browser network layer (`action: { type: 'block' }`) without hitting the server, with one-click **Block URL** from the DevTools panel.
  - **URL Rewrite / Redirect**: Native MV3 URL rewriting via `chrome.declarativeNetRequest` supporting full target URL replacement (`url`), host/port/path replacement (`transform`, e.g. forwarding a domain to `localhost:3000` while keeping path and query), and regex URL replacement (`\1`, `\2`, e.g. rewriting `/api/v1/(.*)` to `/api/v2/\1`), complete with rewritten URL preview and loop detection.
  - **Request Headers**: `set`, `append`, or `remove` headers (including browser-restricted headers like `Origin`, `Referer`, `User-Agent`, `Cookie`) via `chrome.declarativeNetRequest`.
  - **Query Parameters**: `set` or `remove` URL query parameters via `chrome.declarativeNetRequest`.
  - **Request Body**: `replace`, `json-merge` (deep merge), and `json-path` (`set`/`remove` with dot and array index paths) via Main World `fetch` / `XMLHttpRequest` hooks.
- **Response Modification & Mocking**:
  - **Response Headers & Status Code**: Modify status code, status text, and response headers.
  - **Response Body**: Full replacement, JSON deep merge, or JSONPath patching.
  - **Short-Circuit Mock & Delay**: Return mocked responses directly without hitting the network, with optional simulated latency (ms).
- **Real-Time Control**: Global enable/disable switch, per-rule toggle switches, **drag-and-drop priority ordering in both the Workbench sidebar and the Popup** (with `↑` / `↓` buttons retained as a keyboard/accessibility fallback), **rule deletion in both the Popup and the Workbench with a custom two-step confirmation**, and JSON config import/export.
- **Drag-to-Reorder & Safe Deletion**: Reorder rules by dragging the `⋮⋮` handle on the left of each row — a blue insertion line previews the drop position. Reordering works inside search-filtered views by mapping visible rows back to their real `config.rules` indices, persists to `chrome.storage.local`, and immediately rebuilds DNR rules with `priority = 10000 - index`. The delete button (red trash icon) in both the Popup and the Workbench sidebar opens a themed confirmation dialog with the rule name; nothing is deleted until **Delete** is pressed, and `Esc` / **Cancel** / backdrop clicks cancel the action.
- **Popup Cookie Manager (`cookies` permission)**: A second Popup tab lists the cookies sent with the active page (name, value, domain, path, expiry, `HttpOnly` / `Secure` / `SameSite`) with instant search, long-value expand/collapse, a per-value show/hide eye toggle for safe screenshots, value copy, and create/edit/delete (deletion requires confirmation). Batch actions copy the filtered list as a `Cookie:` request header, JSON, or a ready-to-run `curl -b '...'` command, export it as a JSON or Netscape cookie file, import cookies from a `.json` / `.txt` file or pasted text (with format auto-detection and a preview before writing), and bulk-delete either the whole site or only the filtered results behind a confirmation that shows the count. Partitioned cookies (CHIPS) display their top-level site and keep the `partitionKey` on edit, rename, import, and delete; the form can create a partitioned cookie and automatically enables `Secure` (with a `SameSite=None` recommendation). The `cookies` permission is used exclusively to read and write cookies locally through `chrome.cookies`; no cookie data leaves your device. A **Source** picker at the top of the Cookie view switches between the top-level page origin and every distinct iframe origin reported by the extension's frame content script: same-origin iframes are merged, each iframe is badged as **iframe**, cross-site frames get an extra **Cross-site** badge, and search, copy, edit, delete, import, and export all operate on the selected source.
- **Cookie Protection & Blocking (Options → Guard, `cookies` permission)**: Protect a cookie from site overwrites with the lock button in the Popup cookie list; the extension snapshots its value and attributes locally and writes the snapshot back through `chrome.cookies` whenever the site changes or deletes it. The ban button creates a block filter by domain, domain + name, or domain + value (values longer than 64 characters are truncated), and matching cookies are removed right after they are written. Because Chrome MV3 cannot veto a cookie write (`webRequestBlocking` is unavailable), both features react to `chrome.cookies.onChanged` with a millisecond-scale window; our own writes are ignored for 1.5s and each cookie is retried at most 3 times per 5 seconds to avoid an endless write/restore loop. The Options **Guard** view (`#cookies`) manages protection snapshots (masked values), filters with AND conditions and regex validation, per-filter hit counts, and the 20 most recent restore/block events. Everything stays in `chrome.storage.local`; cookie values are never uploaded or written to the event log.
- **DevTools Network Monitor Panel (`HTTP Interceptor`)**: Dedicated Chrome DevTools panel listening to `chrome.devtools.network` traffic with URL/method/status search, resource-type filters, Preserve log, matched-rule badges, automatic Chrome DevTools Light/Dark theme matching with a top-bar manual switcher (`Auto (DevTools)` / `Light` / `Dark`), and one-click **Edit / Remove / Redirect / Mock / Create Rule** buttons on Headers, Query Params, Payload, and Response that prefill an unsaved draft in the Options Workbench (`options.html`). Every header and query-parameter row also gets a compact **Copy** menu that copies just the value or the full `Name: Value` line into the clipboard (with a transient **Copied** state and a manual-selection fallback when the clipboard is blocked). A third **Cookie Check** tab reconciles the selected request's `Cookie` header against `chrome.cookies.getAll` for the same URL, marking each name as **Match**, **Changed (stale)**, **Expected but missing (missing)** with SameSite / Secure / Path / CHIPS-partition reasons, or **No longer stored (extra)**; entries whose `Cookie` header is rewritten by a matching rule carry a **Modified by rule** badge that opens that rule in the Workbench, and a searchable page-cookie table supports copy, edit, and confirmed delete while preserving `partitionKey`. A **Source** picker above the page-cookie section scopes that table to the inspected page or any of its iframe origins, and selecting a network request automatically switches the source to that request's frame origin (with a highlight) until you pick an origin manually;
- **Intercept Logs & Diagnostics**: Isolated ring-buffer log storage (up to 200 entries) recording Main World `fetch`/`XHR` actions as well as browser-restricted skips/degradations—including `no-cors` opaque responses (`opaque-no-cors`), invalid JSON payloads (`invalid-json-body`), and unsupported binary/streaming bodies (`unsupported-body-type`). The current filtered log view can be exported as a self-contained JSON document (`schemaVersion`, export timestamp, extension version, per-entry actions/status/diagnostics); textual bodies are truncated at 32 KiB with a `truncated` flag, and binary content is never base64-embedded. Clearing logs also requires a two-step confirmation that shows the current entry count; nothing is removed until **Clear** is pressed, and `Esc` / **Cancel** / backdrop clicks cancel.
- **Bilingual i18n (`zh-CN` / `en`)**: Built-in Simplified Chinese and English UI with automatic browser language detection (`auto`) and instant switching in both Popup and Workbench, plus native Chrome `_locales` metadata (`__MSG_extName__`, `__MSG_extDescription__`, `__MSG_actionTitle__`).
- **Custom JS Scripts (Offscreen + Sandboxed Iframe)**: Execute `async/await` `onRequest` and `onResponse` JavaScript hooks inside an isolated MV3 sandboxed iframe (`sandbox.html`) hosted by an Offscreen document (`offscreen.html`), with built-in **CodeMirror 6** JavaScript/JSON syntax highlighting, configurable **Priority** (higher runs first across matched rules), **Execution Order** (`before-declarative` or `after-declarative`), timeout protection, `console` capture, dynamic short-circuit mocking, and a built-in dry-run tester in the Workbench.
- **Strict CSP Compatible**: Declarative rules run natively, while custom JS executes in Chrome's dedicated extension `sandbox` page (`origin: "null"`) rather than page DOM `<script>` injection, preserving compatibility with strict page CSPs.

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

## License

This project is open source under the [MIT License](./LICENSE).

Copyright (c) 2026 yqy7
