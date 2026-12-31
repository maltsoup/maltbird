# MaltCord plugins in Maltbird

These are the plugins ported from [maltsoup/MaltCord](https://github.com/maltsoup/MaltCord) into Maltbird's bundled plugin folder. Each one is a standalone TypeScript plugin under `plugins/<name>/` with its metadata in `manifest.ts`. `web/tools/bundle-plugins.ts` bundles each into `web/plugins/<name>.js` and lists it in `index.json` and `version.json` next to the Rust/WASM plugins.

Source snapshot: `maltsoup/MaltCord` `main` at `baadb19dc290eb1c31bb1e2bcb0961d42ad296f5` (2026-12-09).

| Maltbird plugin | MaltCord source | Author credit |
|---|---|---|
| `bookmarks` | `src/testcordplugins/Bookmarks/index.tsx` | sirphantom89 |
| `message-reminders` | `src/testcordplugins/MessageReminders/index.tsx` | sirphantom89 |
| `word-count` | `src/testcordplugins/wordCount/index.tsx` | x2b |
| `bold-text` | `src/testcordplugins/boldText/index.ts` | Sharp |
| `clap-text` | `src/testcordplugins/clapText/index.ts` | Sharp |
| `small-caps` | `src/testcordplugins/smallCaps/index.ts` | Sharp |
| `vaporwave-text` | `src/testcordplugins/vaporwaveText/index.ts` | Sharp |

The text-command plugins were adapted from files that originated in Vencord and are maintained in TestCord/MaltCord; their `Copyright (c) 2026 Vendicated and contributors` header is kept. `word-count` carries its 2024 header.

## What changed in the port

MaltCord plugins patch Discord's webpack modules and draw React in the Electron client. Phoenix plugins live behind the typed `phoenix` API in `crates/runtime/phoenix.d.ts`, so the ports keep each plugin's behavior and user-facing text but use Phoenix surfaces.

- **bookmarks**: the hover bookmark button, header menu and searchable server-filter modal became two message-menu rows (`Bookmark message`, `Remove bookmark`, each shown only when it applies) and a `/bookmarks` command whose chooser lists up to 25 bookmarks (newest first) and then offers Jump or Remove. Storage is the plugin's own `phoenix.storage` entry, capped at 500. Jumping opens `discord://-/channels/<guild|@me>/<channel>/<message>` through `phoenix.ui.openUrl` on desktop, or copies the `https://discord.com/channels/...` link where `openUrl` is absent (phones). The guild id comes from the message's `guild_id`, falling back to `phoenix.here()` when the bookmarked channel is open. Needs the `links` permission.
- **message-reminders**: same five presets and the same `atHour` logic (`This evening` is 18:00 today or tomorrow, `Tomorrow morning` is 09:00 tomorrow). The preset list is a native submenu on desktop; the row's `onPress` opens a chooser for phones, which ignore submenus. `setInterval(30s)` is a loop around `phoenix.sleep(30_000)` that `phoenix.onUnload` stops; due reminders fire as `phoenix.ui.notify` with `durationMs: 0` so the reminder stays until dismissed, and pressing it jumps to the message. The `/reminders` command lists pending reminders and offers Jump or Cancel. Reminders persist in plugin storage with the same id shape (`<messageId>-<remindAt>`). Needs the `links` permission.
- **word-count**: unchanged `countWords`/`isWhitespaceCode` algorithm and threshold (more than five words), registered as a content message accessory at priority 2, rendering the same `N words, M characters` line. `M` is the raw content length, as in MaltCord.
- **bold-text, clap-text, small-caps, vaporwave-text**: same transforms, each a slash command with one required `message` text option that returns the transformed string for Phoenix to send. `args` is used as a fallback when the options object is absent. `small-caps` maps `q` to `q`; MaltCord's table maps it to `" q"` with a stray leading space, which this port does not carry over.

## Licensing

MaltCord is distributed under the GNU General Public License v3.0; its license text is copied next to this file as [`LICENSE`](LICENSE), and each ported source file keeps the upstream copyright line and carries `SPDX-License-Identifier: GPL-3.0-or-later`. Sunbird itself is under the EUPL-1.2 (see the repository's `LICENSE`). Review the licenses before publishing binaries of a combined build.

## Tests performed

- `node web/tools/bundle-plugins.ts --out <dir> bookmarks message-reminders word-count bold-text clap-text small-caps vaporwave-text` with esbuild 0.28.2: all seven bundles built; each starts with the manifest-derived `// @description`, `// @version`, `// @author` (and `// @permissions links` for bookmarks and message-reminders) lines the runtime reads.
- `node web/tools/test-maltcord-plugins.mjs <dir>`: loads each bundle in a Node `vm` context with a mocked `phoenix` (storage round-tripped through JSON, fake clock, controllable `sleep`, recorded UI calls). It checks the command transforms, word-count threshold and output, bookmark add/remove/visibility, guild-id fallback, chooser flows, jump links in desktop and phone modes, reminder presets, due-reminder firing and persistence, and that unloading stops the timer loop.

## Tests not performed

- No bundle was loaded into the real QuickJS runtime or into Discord Phoenix, on desktop or on a phone. The mock follows `phoenix.d.ts` but does not exercise Rust-side argument decoding, permission checks, or how Phoenix lays out the menu rows, dialogs and notification.
- No Rust crate was rebuilt for this change; the only Rust-reachable edits are two display-string literals in `crates/runtime-desktop`.
