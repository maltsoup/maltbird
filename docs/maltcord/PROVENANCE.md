# MaltCord plugins in Maltbird

These are the plugins ported from [maltsoup/MaltCord](https://github.com/maltsoup/MaltCord) into Maltbird's bundled plugin folder. Each one is a standalone TypeScript plugin under `plugins/<name>/` with its metadata in `manifest.ts`. `web/tools/bundle-plugins.ts` bundles each into `web/plugins/<name>.js` and lists it in `index.json` and `version.json` next to the Rust/WASM plugins.

Source snapshot: `maltsoup/MaltCord` `main` at `baadb19dc290eb1c31bb1e2bcb0961d42ad296f5` (2026-12-09).

Coverage is tracked for every plugin folder and BetterDiscord plugin file in [`INVENTORY.md`](INVENTORY.md) and [`inventory.json`](inventory.json). The architecture limits and API mapping are in [`API-COMPATIBILITY.md`](API-COMPATIBILITY.md). A plugin is only listed below when its Phoenix implementation exists and its bundle passes the mocked test suite.

## Ported plugins

| Maltbird plugin | MaltCord source | Source author credit |
|---|---|---|
| `bookmarks` | `src/testcordplugins/Bookmarks/index.tsx` | sirphantom89 |
| `message-reminders` | `src/testcordplugins/MessageReminders/index.tsx` | sirphantom89 |
| `word-count` | `src/testcordplugins/wordCount/index.tsx` | x2b |
| `bold-text` | `src/testcordplugins/boldText/index.ts` | Sharp |
| `clap-text` | `src/testcordplugins/clapText/index.ts` | Sharp |
| `small-caps` | `src/testcordplugins/smallCaps/index.ts` | Sharp |
| `vaporwave-text` | `src/testcordplugins/vaporwaveText/index.ts` | Sharp |
| `space-out` | `src/testcordplugins/spaceOut/index.ts` | Sharp |
| `starify` | `src/testcordplugins/starify/index.ts` | Sharp |
| `leet-text` | `src/testcordplugins/leetText/index.ts` | Sharp |
| `annoiler` | `src/testcordplugins/annoiler/index.ts` | x2b |
| `vibe-check` | `src/testcordplugins/vibeCheck/index.ts` | Sharp |
| `poll-maker` | `src/testcordplugins/pollMaker/index.ts` | Dann |
| `ship-calc` | `src/testcordplugins/shipCalc/index.ts` | Sharp |
| `freaky` | `src/testcordplugins/Freaky/index.ts` | x2b |
| `wiki-lookup` | `src/testcordplugins/wikiLookup/index.ts` | Sharp |
| `define` | `src/testcordplugins/define/index.ts` | Sharp |
| `auto-vaporwave` | `src/testcordplugins/autoVaporwave/index.ts` | Sharp |
| `embedded-urls` | `src/testcordplugins/embeddedURLs/index.ts` | Dadian1 |
| `grammar` | `src/testcordplugins/grammar/index.ts` | x2b |
| `write-upper-case` | `src/equicordplugins/writeUpperCase/index.ts` | Samwich, KrystalSkull |
| `grammar-fix` | `src/testcordplugins/grammarFix/index.ts` | x2b |
| `polish-wording` | `src/equicordplugins/polishWording/index.ts` | Samwich, WKoA |
| `chatgpt` | `src/testcordplugins/chatGPT/index.ts` | x2b |
| `clan-switcher` | `src/testcordplugins/ClanSwitcher/index.ts` | unlisted in source |
| `google-that` | `src/equicordplugins/googleThat/index.tsx` | Samwich, KrystalSkull |
| `embed-builder` | `src/testcordplugins/embedBuilder/index.tsx` | Mifu, LOSTSTR |
| `fake-indicators` | `src/testcordplugins/FakeIndicators/index.tsx` | unlisted in source |
| `wakatime` | `src/testcordplugins/Wakatime/index.tsx`, `native.ts` | Neon, thororen |
| `safe-numbers` | `src/testcordplugins/safeNumbers/index.tsx` | x2b |
| `nyaaa` | `src/testcordplugins/nyaaa/index.tsx` | x2b |
| `abreviation` | `src/testcordplugins/abreviation/index.tsx` | x2b |
| `chinese-whispers` | `src/testcordplugins/ChineseWhispers/index.ts` | x2b |
| `opsec` | `src/testcordplugins/OpSec-Illegalcord/index.tsx` | Solace, irritably |

The text-command plugins were adapted from files that originated in Vencord and are maintained in TestCord/MaltCord; their `Copyright (c) 2026 Vendicated and contributors` header is kept, with the year from the file they came from. `clan-switcher` and `fake-indicators` keep a generic credit because the upstream metadata does not list usable author names (the `FakeIndicators` source is an empty placeholder scaffold with no hooks, commands, settings or UI, and the port is likewise a no-op with the same description, version and credit). `MaltCord`'s `src/plugins/clearURLs` is not a new port: Maltbird already bundles the Rust `clear-urls` plugin for the same job, and the inventory marks it `upstream-equivalent`.

## What changed in the port

MaltCord plugins patch Discord's webpack modules and draw React in the Electron client. Phoenix plugins live behind the typed `phoenix` API in `crates/runtime/phoenix.d.ts`, so the ports keep each plugin's behavior and user-facing text where the API allows, and use Phoenix surfaces instead.

### Bookmarks, reminders and display

- **bookmarks**: the hover bookmark button, header menu and searchable server-filter modal became two message-menu rows (`Bookmark message`, `Remove bookmark`, each shown only when it applies) and a `/bookmarks` command whose chooser lists up to 25 bookmarks (newest first) and then offers Jump or Remove. Storage is the plugin's own `phoenix.storage` entry, capped at 500. Jumping opens `discord://-/channels/<guild|@me>/<channel>/<message>` through `phoenix.ui.openUrl` on desktop, or copies the `https://discord.com/channels/...` link where `openUrl` is absent (phones). The guild id comes from the message's `guild_id`, falling back to `phoenix.here()` when the bookmarked channel is open. Needs the `links` permission.
- **message-reminders**: same five presets and the same `atHour` logic (`This evening` is 18:00 today or tomorrow, `Tomorrow morning` is 09:00 tomorrow). The preset list is a native submenu on desktop; the row's `onPress` opens a chooser for phones, which ignore submenus. `setInterval(30s)` is a loop around `phoenix.sleep(30_000)` that `phoenix.onUnload` stops; due reminders fire as `phoenix.ui.notify` with `durationMs: 0` so the reminder stays until dismissed, and pressing it jumps to the message. The `/reminders` command lists pending reminders and offers Jump or Cancel. Reminders persist in plugin storage with the same id shape (`<messageId>-<remindAt>`). Needs the `links` permission.
- **word-count**: unchanged `countWords`/`isWhitespaceCode` algorithm and threshold (more than five words), registered as a content message accessory at priority 2, rendering the same `N words, M characters` line. `M` is the raw content length, as in MaltCord.

### Text commands

- **bold-text, clap-text, small-caps, vaporwave-text, space-out, starify, leet-text, annoiler, poll-maker, ship-calc, freaky**: each is a slash command with the required text option from the source. They return the transformed string for Phoenix to send; `args` is used as a fallback when the options object is absent. `poll-maker` reports a bad poll through `ctx.reply` (shown only to the user), so nothing is sent to the channel. `freaky` and `vibe-check` keep the source suffix and vibe lists. `small-caps` maps `q` to `q`; MaltCord's table maps it to `" q"` with a stray leading space, which this port does not carry over.
- **vibe-check**: no options, returns a random entry from the same ten-line `VIBES` list with `Math.floor(Math.random() * VIBES.length)`.

### Lookups and ChatGPT

- **wiki-lookup**: fetches the Wikipedia REST summary with `phoenix.fetch` and answers with `ctx.reply`, so the result is local to the user instead of a bot message. Keeps the not-found, disambiguation and failure replies. Needs `http`. The request adds a descriptive `User-Agent` header because the Wikimedia REST API expects one.
- **define**: fetches the dictionaryapi.dev entry with `phoenix.fetch`, shows up to three meanings with the first definition and optional example, and sends the same `📖 **word**` header through `ctx.reply`. Needs `http`.
- **chatgpt**: keeps `/chatgpt` and `/chatgpt-info`, the model list, the default system prompt, key validation (`sk-` or `sk-proj-`, longer than 20 characters), the request body shape and the success/error replies. The API key is a `secret` setting; `http` is required. Notifications use `phoenix.ui.notify`. The busy flag is now owned by the request that set it, so a second `/chatgpt` while one is in flight cannot clear `isProcessing` through its early-return `finally`; the upstream code has that race.
- **google-that**: keeps `/googlethat` with the required `input` option, the ten search engines, the custom engine URL override and the four link formats (bare URL, angle-bracket no-embed, markdown hyperlink with and without embed). The option value falls back to raw `args`. No extra permissions are needed because it only returns text.
- **embed-builder**: keeps `/embedbuild` and `/embedfield` with the same options, field splitting, hex color parsing, `timestamp: new Date().toISOString()` and `defaultColor`/`autoCopy` settings. The upstream `sendBotMessage` local reply became `ctx.reply`, so the JSON and note stay visible only to the user instead of being posted to the channel; `copyToClipboard` became `phoenix.ui.copy`. The manifest keeps `enabled: false` as upstream.

### Opt-in HTTP and placeholders

- **wakatime**: the native Electron IPC helper is replaced by a direct `phoenix.fetch` POST to `https://api.wakatime.com/api/v1/users/current/heartbeats` with the same `Authorization: Basic base64(key + ":")` header, `X-Machine-Name`, JSON body (`time`, `entity: "Discord"`, `type: "app"`, `project`, `plugin: "testcord/discord-wakatime"`) and 120-second `phoenix.sleep` loop. The API key uses `type: "secret"` and the same `^waka_[A-Za-z0-9_-]{1,200}$` validation; machine and project names keep the 200-character and line-break checks. `enabled: false` is kept. Phoenix `FetchInit` has no abort signal or `redirect: "error"` equivalent, so a hung request is bounded only by the runtime's own fetch timeout and the in-flight guard; a request completing after unload is ignored through a generation counter. Needs `http`.
- **fake-indicators**: the upstream plugin is an empty scaffold with no hooks, commands, settings or UI. The bundle is deliberately empty and keeps the same manifest metadata.

### Outgoing message hooks

- **auto-vaporwave**: `phoenix.messages.onSend` applies the same printable-ASCII fullwidth mapping, including the ideographic space, and leaves empty messages alone. Needs `messages`.
- **embedded-urls**: keeps the same settings, provider defaults, host/origin checks, code-span and code-block skipping, angle-link skipping and trailing-punctuation/parenthesis trimming. QuickJS has no browser `URL` constructor, so the port parses absolute http(s) URLs directly and normalizes default ports 80/443; it does not perform the full WHATWG normalizations (IDNA, dot-segment resolution, percent-encoding repair). Social-host links are matched without depending on those. Needs `messages`.
- **grammar**: keeps the capitalization and apostrophe-restoration passes and the same contraction table. The blocked-words list is filtered after splitting, so an empty setting means no blocked words instead of `[""]` matching every sentence and disabling capitalization. Needs `messages`.
- **write-upper-case**: keeps sentence splitting, blocked-prefix skipping and the default blocked list `http, https, ok`. The same empty-list filter applies. Needs `messages`.
- **polish-wording**: keeps all seven settings, the contraction map, code-block placeholders, apostrophe insertion, contraction expansion, capitalization guard for URLs, period insertion with URL skipping and frequency roll. Upstream's sentence splitter deliberately does not split after a period (the regex has `(?<!\.)`); that behavior is preserved and tested. Needs `messages`.
- **grammar-fix**: loads the pinned dictionary over `http` when the plugin starts and registers the message hook only after the fetch succeeds, matching the source's start listener. The dictionary URL, word replacement regex, punctuation check and capitalization regex are preserved. If the fetch fails, the error is logged and no hook is registered. Needs `messages` and `http`.
- **safe-numbers**: keeps the ten mathematical sans-serif digit mappings and the URL/angle-token skip regex. Sends go through `phoenix.messages.onSend`; edits go through `phoenix.discord.onRequest` for `PATCH /channels/<id>/messages/<id>` with JSON body rewriting, because Phoenix `onSend` only covers the message box. The hidden `isActive` setting is now visible so the plugin can be toggled from settings, and the React header bar button is `phoenix.ui.addHeaderButton` with a live `SafeNumbers: ON/OFF` label. Needs `messages` and `discord-write`.
- **nyaaa**: keeps the word map, phonetic rules, protected-span regexes, faces, tildes, optional stutter and `!name`/`!shorthand` name command. Sends use `messages.onSend`; edits use `discord.onRequest` PATCH rewriting and obey the `edits` switch. `/nyaaa` returns transformed text. The React header button and settings selector became `ui.addHeaderButton` plus the `nyaaMode`/`edits`/`faces`/`tildes`/`stutter` settings. Needs `messages` and `discord-write`.
- **abreviation**: keeps the abbreviation parser, punctuation preservation, case-sensitivity switch, custom override map, expansion logs and notifications. The DOM `keydown` listener is now `phoenix.ui.addShortcut` parsed from `toggleKeybind` (default `ctrl+shift+a`), rejecting keybinds without `ctrl`/`alt` or a key with a warning log; `phoenix.ui.addShortcut` is optional and desktop-only, so phones have no toggle shortcut. Notifications use `phoenix.ui.notify`. Needs `messages`.
- **chinese-whispers**: the async translation chain could not stay in synchronous `messages.onSend`, so it intercepts `POST /channels/<id>/messages` through `phoenix.discord.onRequest`, whose handler may return a Promise and rewrite the JSON body before sending. Keeps the 108-language list, `/108` intensity slider (with `step: 1` replacing Vencord markers) and shuffle switch. Upstream's `comedicChineseWhispers` takes `language` but shuffles the outer `languages` array when `shuffle` is on, so the message being sent uses the unshuffled slice; this port shuffles the selected chain before appending `"en"`, which makes the setting affect the current message as described. The default intensity sends up to 109 sequential Google Translate requests. Phoenix waits at most 60 seconds for an `onRequest` Promise and drops the request after that, so slow links or high intensity can still hit the timeout even though the handler catches fetch errors and leaves the original body in place. Needs `http` and `discord-write`.
- **opsec**: the punctuation, contraction, capitalization, spacing, quote, custom replacement, English/Italian language detection and contextual correction tables are copied from the upstream `OpSec-Illegalcord` source with the original Vencord/TestCord attribution. It registers one `messages.onSend` transform. The upstream `(window as any).DiscordModules?.MessageStore` reply lookup has no Phoenix equivalent, so contextual vocabulary comes only from the outgoing message; replies and nearby-message context are not read. The twelve settings keep their defaults and descriptions with titles added, and `contextualWindow` remains present but unused as in the source. Needs `messages`.

### Settings and account state

- **clan-switcher**: replaces the source's webpack token extraction with `phoenix.discord.put("/users/@me/clan", ...)`, so the request uses Phoenix's signed-in session and no token is read or logged. Keeps comma-separated clan ids, cycling, and `Math.max(1, intervalSeconds || 5)` behavior, with the first switch after one interval. The setting is bounded to 1 to 3600 seconds because `phoenix.sleep` accepts at most an hour. Needs `discord-write`.

## Licensing

MaltCord is distributed under the GNU General Public License v3.0; its license text is copied next to this file as [`LICENSE`](LICENSE), and each ported source file keeps the upstream copyright line and carries `SPDX-License-Identifier: GPL-3.0-or-later`. Sunbird itself is under the EUPL-1.2 (see the repository's `LICENSE`). Review the licenses before publishing binaries of a combined build.

## Tests performed

- `node web/tools/bundle-plugins.ts --out <dir> <all 34 names>` with esbuild 0.28.2 built all 34 bundles. Each bundle was checked with `node --check` and starts with the manifest-derived `// @description`, `// @version`, `// @author` and optional `// @enabled false` / `// @permissions` lines the runtime reads.
- `node web/tools/test-maltcord-plugins.mjs <dir>` loads each bundle in a Node `vm` context with a mocked `phoenix`: storage round-tripped through JSON, a fake clock, controllable `sleep`, recorded UI calls, a settings mock that reads live values, recorded `messages.onSend`, `discord.onRequest`, `ui.addHeaderButton` and `ui.addShortcut` mocks, a mocked `fetch`, and a mocked `discord.put`. All 34 plugin suites passed. The newest nine cover the no-op placeholder bundle, command output and fallbacks, `ctx.reply` JSON payloads with a fixed clock, clipboard copies, `secret` setting typing, WakaTime sleep/fetch headers, body, debug log, invalid key/name handling, HTTP failure and unload generation, digit replacement outside URLs/angle tokens, PATCH rewrite filtering, header button label toggles, `nyaaa` transforms and edits, name shorthand, face/tilde output, abbreviation expansion and custom/case settings, shortcut parsing and toggle notifications, async translation chains with per-message shuffle, request filtering and error pass-through, OpSec capitalization, contractions, spacing, custom replacements and Italian accents, and unload removal of every registered hook/button/shortcut.
- `node scripts/maltcord/inventory.mjs --root <MaltCord> --snapshot <commit> --typescript <typescript.js>` scanned 898 plugin folders and 4 BetterDiscord files, and generated `INVENTORY.md` and `inventory.json` with 902 rows and status counts (34 ported, 1 upstream-equivalent, 0 candidate-pure).

## Tests not performed

- No bundle was loaded into the real QuickJS runtime or into Discord Phoenix, on desktop or on a phone. The mock follows `phoenix.d.ts` but does not exercise Rust-side argument decoding, permission checks, `phoenix.discord.onRequest` asynchronous timeout and body handling, `phoenix.discord.put` request encoding, header button layout, shortcut registration on desktop, the real `phoenix.fetch` redirect/CORS behavior, secure storage of the ChatGPT and WakaTime secrets, or how Phoenix lays out settings pages, dialogs, notifications and menu rows.
- No live call to Wikipedia, dictionaryapi.dev, OpenAI, the dictionary raw file, Google Translate, WakaTime or Discord's clan endpoint was made. Those were mocked.
- No Rust crate was rebuilt for this change. The only Rust edits are the two display-string literals in `crates/runtime-desktop` from the first rebrand commit.
- No claim is made that the 867 remaining entries are undetectable, compatible, or finished. They are not ported, and the inventory says why (`814` blocked first by webpack/patcher internals, `16` by React UI, `20` by DOM/Electron/native APIs, `9` CSS-only themes needing rewrites, `3` unparsed and `5` internal helpers; `clear-urls` covers the one upstream-equivalent folder).
