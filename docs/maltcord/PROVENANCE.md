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

The text-command plugins were adapted from files that originated in Vencord and are maintained in TestCord/MaltCord; their `Copyright (c) 2026 Vendicated and contributors` header is kept, with the year from the file they came from. `clan-switcher` keeps a generic credit because the upstream `authors` array is empty. `MaltCord`'s `src/plugins/clearURLs` is not a new port: Maltbird already bundles the Rust `clear-urls` plugin for the same job, and the inventory marks it `upstream-equivalent`.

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

### Outgoing message hooks

- **auto-vaporwave**: `phoenix.messages.onSend` applies the same printable-ASCII fullwidth mapping, including the ideographic space, and leaves empty messages alone. Needs `messages`.
- **embedded-urls**: keeps the same settings, provider defaults, host/origin checks, code-span and code-block skipping, angle-link skipping and trailing-punctuation/parenthesis trimming. QuickJS has no browser `URL` constructor, so the port parses absolute http(s) URLs directly and normalizes default ports 80/443; it does not perform the full WHATWG normalizations (IDNA, dot-segment resolution, percent-encoding repair). Social-host links are matched without depending on those. Needs `messages`.
- **grammar**: keeps the capitalization and apostrophe-restoration passes and the same contraction table. The blocked-words list is filtered after splitting, so an empty setting means no blocked words instead of `[""]` matching every sentence and disabling capitalization. Needs `messages`.
- **write-upper-case**: keeps sentence splitting, blocked-prefix skipping and the default blocked list `http, https, ok`. The same empty-list filter applies. Needs `messages`.
- **polish-wording**: keeps all seven settings, the contraction map, code-block placeholders, apostrophe insertion, contraction expansion, capitalization guard for URLs, period insertion with URL skipping and frequency roll. Upstream's sentence splitter deliberately does not split after a period (the regex has `(?<!\.)`); that behavior is preserved and tested. Needs `messages`.
- **grammar-fix**: loads the pinned dictionary over `http` when the plugin starts and registers the message hook only after the fetch succeeds, matching the source's start listener. The dictionary URL, word replacement regex, punctuation check and capitalization regex are preserved. If the fetch fails, the error is logged and no hook is registered. Needs `messages` and `http`.

### Settings and account state

- **clan-switcher**: replaces the source's webpack token extraction with `phoenix.discord.put("/users/@me/clan", ...)`, so the request uses Phoenix's signed-in session and no token is read or logged. Keeps comma-separated clan ids, cycling, and `Math.max(1, intervalSeconds || 5)` behavior, with the first switch after one interval. The setting is bounded to 1 to 3600 seconds because `phoenix.sleep` accepts at most an hour. Needs `discord-write`.

## Licensing

MaltCord is distributed under the GNU General Public License v3.0; its license text is copied next to this file as [`LICENSE`](LICENSE), and each ported source file keeps the upstream copyright line and carries `SPDX-License-Identifier: GPL-3.0-or-later`. Sunbird itself is under the EUPL-1.2 (see the repository's `LICENSE`). Review the licenses before publishing binaries of a combined build.

## Tests performed

- `node web/tools/bundle-plugins.ts --out <dir> <all 25 names>` with esbuild 0.28.2 built all 25 bundles. Each bundle was checked with `node --check` and starts with the manifest-derived `// @description`, `// @version`, `// @author` and `// @permissions` lines the runtime reads.
- `node web/tools/test-maltcord-plugins.mjs <dir>` loads each bundle in a Node `vm` context with a mocked `phoenix`: storage round-tripped through JSON, a fake clock, controllable `sleep`, recorded UI calls, a settings mock that reads the live values, a recorded `messages.onSend` hook, a mocked `fetch`, and a mocked `discord.put`. All 25 plugin suites passed, covering command output and fallbacks, invalid poll replies, deterministic random picks, lookup success/failure/disambiguation/network-error paths, permission banners, message transforms, settings changes, code-span protection, CORS-free fetch body shape, concurrent request handling, notification text, unload cleanup and clan cycling.
- `node scripts/maltcord/inventory.mjs --root <MaltCord> --snapshot <commit> --typescript <typescript.js>` scanned 898 plugin folders and 4 BetterDiscord files, and generated `INVENTORY.md` and `inventory.json` with 902 rows and status counts.

## Tests not performed

- No bundle was loaded into the real QuickJS runtime or into Discord Phoenix, on desktop or on a phone. The mock follows `phoenix.d.ts` but does not exercise Rust-side argument decoding, permission checks, `phoenix.discord.put` request encoding, the real `phoenix.fetch` redirect/CORS behavior, secure storage of the ChatGPT secret, or how Phoenix lays out settings pages, dialogs, notifications and menu rows.
- No live call to Wikipedia, dictionaryapi.dev, OpenAI, the dictionary raw file or Discord's clan endpoint was made. Those were mocked.
- No Rust crate was rebuilt for this change. The only Rust edits are the two display-string literals in `crates/runtime-desktop` from the first rebrand commit.
- No claim is made that the 840-plus `blocked-*` entries are undetectable, compatible, or finished. They are not ported, and the inventory says why.
