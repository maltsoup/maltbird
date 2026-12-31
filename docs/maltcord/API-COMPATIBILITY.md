# MaltCord to Maltbird API compatibility

This document maps the surfaces MaltCord plugins use onto the Phoenix plugin API in `crates/runtime/phoenix.d.ts`. It explains why some inventory entries can be ported directly as TypeScript and why most cannot, and gives the replacement path for each blocked category.

Snapshot: `maltsoup/MaltCord` at `baadb19dc290eb1c31bb1e2bcb0961d42ad296f5`. Counts come from [`INVENTORY.md`](INVENTORY.md) and [`inventory.json`](inventory.json).

## Bottom line

MaltCord is an Electron/React/Vencord-style client mod. Its plugins normally:

1. look up Discord's webpack modules by prop or source substring,
2. replace methods inside Discord's running React renderer, or
3. draw React components and inject CSS class selectors.

Maltbird's Phoenix client is native Rust/GPUI. Its plugin host runs bundled JavaScript in QuickJS behind `phoenix`, with explicit hooks for messages, commands, menu rows, settings, HTTP, storage, themes and Discord API requests. It does not expose webpack, React, the DOM, Electron or a Discord authentication token. Therefore:

- A literal copy of all 898 plugin folders and 4 BetterDiscord files is not possible. Copying them would produce bundles that cannot resolve `@webpack`, React, `document`, `window` or `BdApi`.
- A plugin is not ported by changing its import lines. Most need a new implementation against Phoenix surfaces, and many need a native Phoenix feature that does not exist yet.
- The inventory reports every entry so the gap is visible. As of this pass: 39 ported from MaltCord, 1 covered by an existing Maltbird plugin, 0 candidate-pure entries left, 9 CSS-only plugins needing a theme rewrite, 814 blocked first by webpack/patcher internals, 13 by React UI, 18 by DOM/Electron/native APIs, 3 without a plugin entry and 5 internal helper folders. The 902 total is 898 folders plus 4 BetterDiscord files.

Statuses are assigned by first matching blocker in this order: `ported`, `upstream-equivalent`, `internal`, `unparsed`, `blocked-webpack`, `blocked-react`, `blocked-dom-native`, `needs-theme-rewrite`, `candidate-pure`. That makes the buckets disjoint for counting, not a claim that one plugin has only one problem. Most `blocked-webpack` plugins also draw React settings or patch React components. The scanner looks at every source file in a plugin folder and records whether it finds webpack lookups, `Patcher`/patch objects, JSX/React, DOM/browser APIs, Electron/native APIs, CSS-only style management, commands, settings, message hooks and fetches. It is a triage tool, not a proof that an entry has no hidden dependency.

## API map

| MaltCord / Vencord surface | Phoenix equivalent | What carries over | Limit or required rewrite |
|---|---|---|---|
| `definePlugin({ patches, start, stop })` | Top-level plugin module plus `phoenix.onUnload`; hooks register at load and clean up on unload | Metadata and lifecycle intent | There is no general module patch API. Each patch target must become a supported hook or a new Phoenix feature. |
| `@webpack` lookups (`findByProps`, `findByCode`, `findStore`, `waitForStore`, `mapMangledModule`) | None | Nothing at runtime | Blocked. A port needs a Phoenix hook for the behavior being changed, not a replacement webpack finder. |
| `Patcher.instead/after/before` on Discord internals | `phoenix.messages.onSend`, `phoenix.discord.onRequest/onResponse`, `phoenix.gateway` hooks, UI hook points | Request/message interception and menu/accessory hooks where Phoenix exposes them | Arbitrary React component and store patching is unavailable. |
| `Flux` events such as `USER_SETTINGS_PROTO_UPDATE` | Typed `phoenix.gateway.<event>` handles with `phoenix.on(handle, handler)` and `gateway` permission | Event subscription and handlers that run on each dispatch | The plugin receives the gateway payload, not Discord's parsed store objects. QuickJS has no protobuf runtime, so `steam-status-sync` decodes the base64 `PreloadedUserSettings` wire fields itself and caches partial updates; the live payload shape is unverified. |
| React/JSX components, modals, settings panels | `phoenix.settings.define`; `phoenix.ui.addMessageAction`, `addMessageAccessory`, `addMenuAction`, `addProfileTab`, `addProfileSection`, `openPage`, `showFloatingPanel`, `notify`, `choose` | User-facing behavior after redesign | No React. Every UI must be rebuilt with native Phoenix views or simplified into commands/menus. Many `blocked-react` plugins cannot keep their original layout. |
| `enableStyle` / `disableStyle` with `?managed` CSS | `phoenix.themes.setCss(css)` and `phoenix.themes.apply(id)` | Theme tokens and element rules only | Phoenix CSS themes resolve palette tokens (`--bg-primary`, `--bg-secondary`, `--bg-tertiary`, `--bg-elevated`, `--accent-color`, `--text-normal`, `--text-muted`, `--ui-border-color`, `--radius-scale`) and `#id` element rules. They do not accept MaltCord's `[class*="channelTextArea"]`, `body::after`, hover or structural selectors. CSS-only plugins need a theme rewrite or a new native theme property. |
| `CommandsAPI` commands and `sendBotMessage` | `phoenix.commands.register` with options/subcommands and `execute`; `ctx.reply` for local-only text; returning a string sends it; `phoenix.discord.post` for public posts | Command names, option shapes, text transforms, local replies, `/eval` | `sendBotMessage` channels are replaced by command return values or `ctx.reply`. `ctx.reply` is shown only to the user. `Eval` keeps `/eval` and runs JavaScript inside the QuickJS plugin context; upstream's desktop `/native-eval` has no Node/Electron context here and is omitted. |
| `MessageEvents` pre-send listeners, including async listeners | `phoenix.messages.onSend` (synchronous; returning a string replaces text, `false` cancels); async transforms or edits use `phoenix.discord.onRequest` (a handler may return a Promise that waits up to 60s and can rewrite the JSON body of `POST /channels/<id>/messages` or `PATCH /channels/<id>/messages/<id>`) | Sync text transforms, edits and async body rewrites | `onSend` itself does not await promises. Async pre-send plugins need an `onRequest` interceptor with `discord-write`. If the interceptor Promise exceeds 60s, Phoenix drops the request, so `ChineseWhispers` at high intensity and the Groq-backed AI rewrites behind slow links can time out. `Personify`, `TsundereTalk` and `SentFromMyUname` use this route, and `ChineseWhispers` is the main `onRequest` case on phones and desktop alike. Needs `messages` or `discord-write` as the manifest declares. |
| `definePluginSettings`, `settings.store`, `OptionType` | `phoenix.settings.define` with `switch`, `text`, `secret`, `select`, `multiselect`, `number`, `slider`, `color`, `button` and `notice` | Values read live, setting titles/descriptions, defaults, selects, ranges | No Vencord markers/stick-to-markers, component renderers or `placeholder` field. `multiline` text is desktop-only. Setting `onChange` callbacks run only when the user changes the setting, not when the plugin assigns it. Every setting needs a `title`. |
| `HeaderBarAPI` buttons / React header icons | `phoenix.ui.addHeaderButton({ icon, label, onPress })` returning a remover with `update({ icon, label })` | Toggle header buttons such as `SafeNumbers`, `Nyaaa` and `Tsundere Talk` | No React icon component; use a `res://` icon name or another string icon. |
| `addEventListener("keydown")` plugin hotkeys | `phoenix.ui.addShortcut({ key, ctrl?, shift?, alt?, run })` | Desktop plugin shortcuts such as the abbreviation toggle | Optional and desktop-only; `ctrl` or `alt` is required, key names are limited, and phones have no shortcut. |
| `copyToClipboard` | `phoenix.ui.copy(text)` | Clipboard copy for generated JSON | Synchronous, no return value. |
| `showNotification` / `showToast` | `phoenix.ui.notify`, `phoenix.ui.toast` | Notification titles and bodies | No custom React icon; use the native notification and toast shapes. |
| `fetch` | `phoenix.fetch` with `http` permission | URL, method, headers, body, JSON/text | No ambient browser credentials. CORS and redirect hosts apply. Bundle HTTP with the plugin, not against Discord's internal cookies. Used by lookups, WakaTime and the AI rewrites. |
| `TestcordAI` shared provider and `testcordChat` | Per-plugin `phoenix.settings` and `phoenix.fetch` in `personify` and `tsundere-talk` | Groq and OpenAI-compatible chat request and response handling, temperatures, token limits, model selection and secret API keys | `TestcordAI` itself is not ported (its shared chat panel and settings plugin are blocked on webpack/React). Each AI plugin owns its provider settings, defaults to Groq rather than `testcord`, has no shared-model discovery or chat UI, and `tsundere-talk` no longer forces its model. |
| `VencordNative`, `MaltCordNative`, Electron `ipcRenderer`, Node `fs`/`child_process` | Rust host, WASM plugins and native libraries; `phoenix.storage` for small plugin data; `phoenix.fetch` for simple HTTP like WakaTime heartbeats; `phoenix.discord.post` for `/eval` sends | Only after rewriting the native side | QuickJS has no Node or Electron module loader, so `Eval`'s `/native-eval` is omitted. Native plugins are a separate build path under `plugins/*/src/lib.rs`. WakaTime's IPC helper became a direct `phoenix.fetch` POST, losing only the native abort timer and `redirect: "error"` setting. |
| `localStorage` / plugin storage | `phoenix.storage` and `phoenix.stores.sql` | String/JSON plugin state or SQL | No synchronous `localStorage`; storage async shape differs. Ports wrap JSON in the plugin's own key. |
| Webpack token extraction (`webpackChunkdiscord_app.push`) | `phoenix.discord.get/post/put/patch/delete` with session auth | Authenticated Discord API requests | Session tokens and headers are intentionally never exposed to JS. `clan-switcher` uses `phoenix.discord.put` instead of reading a token. |
| Browser `URL`, `URLSearchParams`, `navigator`, `document`, `window`, WebRTC, Web Audio | None in QuickJS; URL parsing can be written in JS or done in Rust/WASM; `phoenix.platform` supplies only the platform name | Pure text parsing, native platform label | Ports cannot rely on DOM/browser globals. `embedded-urls` includes a small absolute-URL parser; this is an approximation of full WHATWG URL behavior. `sent-from-my-uname` cannot read `navigator.userAgent` or a native uname, so its signature is `phoenix.platform` (`android`, `ios`, `windows`, `linux` or `macos`) and its upstream `signatureToUse` setting is dropped. `eval`'s code runs in QuickJS, not a browser or Node context. |
| External URL and protocol opening (`open`, channel links, `steam://`) | `phoenix.ui.openUrl(url)` with `links` permission, desktop only | Opening Discord channel links and `steam://friends/status/<status>` | Optional API; calling it where it is absent no-ops. `bookmarks` falls back to copying a web link, and `steam-status-sync` declares `platform: "desktop"` and does nothing without it. |
| `setTimeout`, `setInterval`, `clearInterval` | `phoenix.sleep(ms)` in an async loop, stopped with a flag in `phoenix.onUnload` | Delays and polling | No ambient timers in QuickJS. Sleep is at most one hour per call. |
| `crypto.getRandomValues` | `phoenix.randomBytes(length)` | Secure bytes where needed | `Math.random` is fine for cosmetic picks (`vibe-check`, `freaky`) but not keys. |
| Discord webpack/React internals in BetterDiscord plugins | None; the BetterDiscord `.plugin.js` format is not the Phoenix format | Nothing automatically | All 4 BetterDiscord files are `blocked-dom-native` and would need native rewrites, not `.plugin.js` loading. |

## What is genuinely portable

The portable set is small because most MaltCord features are UI or client-internal patches:

- Pure text transforms and command formatters. These need almost no API beyond `phoenix.commands.register`, or `discord.onRequest` with `discord-write` when the text is rewritten at send time.
- Synchronous outgoing-message transforms via `phoenix.messages.onSend`.
- Asynchronous pre-send transforms through `phoenix.discord.onRequest` within its 60-second interceptor limit, used by `chinese-whispers`, `personify`, `tsundere-talk` and `sent-from-my-uname`.
- HTTP lookups and API clients that can render results as local command replies or native menus, including the Groq and custom OpenAI-compatible chat calls in the AI rewrite plugins.
- Simple gateway reactions where the payload can be decoded in JavaScript, such as `steam-status-sync` with `phoenix.gateway.userSettingsProtoUpdate`.
- Local developer commands such as `/eval`, with the QuickJS-only limit noted above.
- Simple settings plus a command or message hook. `chatgpt`, `clan-switcher`, `wakatime`, `google-that`, `embed-builder`, `safe-numbers`, `nyaaa`, `abreviation`, `chinese-whispers`, `opsec`, `eval` and `steam-status-sync` fall here, with `fake-indicators` ported as the empty placeholder it is upstream.
- CSS-only plugins only as Phoenix theme rewrites. They are not drop-in ports; the original selectors target Discord's DOM classes.

The 39 written ports use these surfaces. There are no `candidate-pure` entries left: `ChineseWhispers` is handled through `discord.onRequest`, with the 60-second interceptor limit noted above. `personify` and `tsundere-talk` carry local provider settings because the shared `TestcordAI` plugin is still `blocked-webpack`, `eval` keeps only `/eval`, and `steam-status-sync` decodes gateway protobuf itself. The only `upstream-equivalent` is `plugins/clearURLs`, already covered by the bundled Rust `clear-urls` plugin.

## Why the blocked buckets need native Phoenix work

### Webpack and patcher plugins (814 first-blocked)

These plugins `find` a Discord module and rewrite its functions or React components. Phoenix's native client does not run Discord's web client, so there is no webpack registry to search. A port requires one of:

1. A supported Phoenix hook that already covers the behavior, such as `phoenix.discord.onRequest` or a new message action.
2. A new Phoenix core feature or native UI surface that the Rust side exposes to plugins.
3. A Rust/WASM or native-library plugin that hooks the client at the level Phoenix supports.

Doing this per plugin is feature work, not a mechanical port. The tracker keeps each folder visible so a wave can be chosen by feature, not guessed at.

### React UI plugins (13 first-blocked)

These have React/JSX UI without webpack lookups in the entry or dependencies. Their logic may be portable, but their settings/about panels, modals and menus need native Phoenix replacements. They are candidates for a UI rewrite wave after their underlying logic is separated from JSX.

### DOM, Electron and native-API plugins (18 first-blocked)

These use `document`, `window`, `navigator`, WebRTC, Web Audio, `BdApi`, Electron or native bridges. QuickJS does not provide those globals. Some are CSS/DOM observers; some are real native integrations. They need either a Rust/WASM plugin or a Phoenix API addition (for example an SDP hook for `StereoScreenshareAudio`). No amount of TypeScript bundling supplies the missing browser.

### CSS-only plugins (9, `needs-theme-rewrite`)

`CompactCompose`, `CRTEffect`, `HideStatusPrompts`, `NeonGlow`, `PastelMentions`, `ReadableSpoilers`, `Starfield`, `SunsetChat` and `VaporScrollbar` inject selectors such as `body::after`, `[class*="channelTextArea"]`, `div[class*="referenceContainer_"]` and `:has(...)`. Phoenix's theme engine recolours semantic tokens and can target element ids, but it does not parse arbitrary DOM class selectors or pseudo-elements. They are not portable to `themes.setCss` as written. A proper port needs either a deliberately approximate palette theme (visually different, must be labelled as a rewrite) or new native theme/renderer hooks.

### Unparsed and internal entries (8 total)

- 5 internal folders are not standalone plugins: `plugins/_api` (the internal BadgeAPI), `plugins/_core` (core helpers), `equicordplugins/_api`, `equicordplugins/_core` and `testcordplugins/_kamidereCompat`.
- 3 folders have no plugin entry: `equicordplugins/fullVcPfp` has only a README, `testcordplugins/deleteMe` has only CSS, and `testcordplugins/videoStartNotifier` has a README and audio files. They need source review before they can be treated as plugins.

## Inventory rules for future waves

1. Keep `scripts/maltcord/inventory.mjs` as the single source of folder discovery.
2. Do not move an entry to `ported` until a Phoenix implementation exists and has a passing mocked test plus a real runtime check when available.
3. Do not call a CSS palette approximation a port of a DOM-effect plugin; mark it as a rewrite and keep the source entry separate.
4. If a plugin is covered by an existing bundled plugin, use `upstream-equivalent` and say which one.
5. Record features Phoenix lacks in this document first, then implement them in Rust or native plugins. That is how the remaining buckets shrink without inventing compatibility.
