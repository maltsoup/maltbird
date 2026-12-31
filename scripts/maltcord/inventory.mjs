// Inventories every MaltCord plugin directory and BetterDiscord plugin file, compares it with the
// plugins ported to Maltbird, and writes docs/maltcord/inventory.json plus docs/maltcord/INVENTORY.md.
//
// usage:
//   MALTCORD_ROOT=<maltcord checkout> MALTCORD_SNAPSHOT=<commit> node scripts/maltcord/inventory.mjs
//   node scripts/maltcord/inventory.mjs --root <checkout> [--snapshot <commit>] [--typescript <typescript.js>]
//
// Parsing needs the TypeScript compiler. It is loaded from --typescript, MALTCORD_TS, a local
// `typescript` package, or the directory named by NODE_PATH. The script itself has no npm dependencies.
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const repoRoot = fileURLToPath(new URL("../../", import.meta.url));

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2);
    const value = argv[i + 1];
    if (value === undefined || value.startsWith("--")) throw new Error(`${arg} needs a value`);
    out[key] = value;
    i++;
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
const maltcordRoot = resolve(args.root ?? process.env.MALTCORD_ROOT ?? "");
if (!args.root && !process.env.MALTCORD_ROOT) {
  throw new Error("set MALTCORD_ROOT or pass --root <MaltCord checkout>");
}
if (!existsSync(join(maltcordRoot, "src"))) throw new Error(`no src folder in ${maltcordRoot}`);
const snapshot = args.snapshot ?? process.env.MALTCORD_SNAPSHOT ?? "unrecorded";

function loadTypescript() {
  const candidates = [
    args.typescript,
    process.env.MALTCORD_TS,
    "typescript",
    ...(process.env.NODE_PATH ?? "").split(/[;:]/).filter(Boolean).map(dir => join(dir, "typescript")),
  ].filter(Boolean);
  for (const candidate of candidates) {
    try {
      return require(candidate);
    } catch {
      // try the next location
    }
  }
  throw new Error("TypeScript was not found; pass --typescript <typescript.js> or set MALTCORD_TS");
}
const ts = loadTypescript();

// Source tree key -> Maltbird plugin folder. Keep this in step with manifests under plugins/.
const PORTED = {
  "testcordplugins/Bookmarks": "bookmarks",
  "testcordplugins/MessageReminders": "message-reminders",
  "testcordplugins/wordCount": "word-count",
  "testcordplugins/boldText": "bold-text",
  "testcordplugins/clapText": "clap-text",
  "testcordplugins/smallCaps": "small-caps",
  "testcordplugins/vaporwaveText": "vaporwave-text",
  "testcordplugins/spaceOut": "space-out",
  "testcordplugins/starify": "starify",
  "testcordplugins/leetText": "leet-text",
  "testcordplugins/annoiler": "annoiler",
  "testcordplugins/vibeCheck": "vibe-check",
  "testcordplugins/pollMaker": "poll-maker",
  "testcordplugins/shipCalc": "ship-calc",
  "testcordplugins/Freaky": "freaky",
  "testcordplugins/wikiLookup": "wiki-lookup",
  "testcordplugins/define": "define",
  "testcordplugins/autoVaporwave": "auto-vaporwave",
  "testcordplugins/embeddedURLs": "embedded-urls",
  "testcordplugins/grammar": "grammar",
  "equicordplugins/writeUpperCase": "write-upper-case",
  "testcordplugins/grammarFix": "grammar-fix",
  "equicordplugins/polishWording": "polish-wording",
  "testcordplugins/chatGPT": "chatgpt",
  "testcordplugins/ClanSwitcher": "clan-switcher",
  "equicordplugins/googleThat": "google-that",
  "testcordplugins/embedBuilder": "embed-builder",
  "testcordplugins/FakeIndicators": "fake-indicators",
  "testcordplugins/Wakatime": "wakatime",
  "testcordplugins/safeNumbers": "safe-numbers",
  "testcordplugins/nyaaa": "nyaaa",
  "testcordplugins/abreviation": "abreviation",
  "testcordplugins/ChineseWhispers": "chinese-whispers",
  "testcordplugins/OpSec-Illegalcord": "opsec",
  "testcordplugins/Personify": "personify",
  "testcordplugins/tsunderetalk": "tsundere-talk",
  "testcordplugins/eval": "eval",
  "equicordplugins/steamStatusSync": "steam-status-sync",
  "testcordplugins/sentfrommyuname": "sent-from-my-uname",
};

// Already in Maltbird before the MaltCord ports, with the same job. Listed so they are not
// counted as missing, but kept separate from plugins written from MaltCord source.
const UPSTREAM_EQUIVALENTS = {
  "plugins/clearURLs": "clear-urls",
};

const SETS = [
  { name: "plugins", kind: "ts" },
  { name: "equicordplugins", kind: "ts" },
  { name: "testcordplugins", kind: "ts" },
  { name: "Betterdiscordplugins", kind: "betterdiscord" },
];

const TS_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx"]);
const IGNORED_WALK_DIRS = new Set(["node_modules", ".git"]);

function walk(dir, out = []) {
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    if (IGNORED_WALK_DIRS.has(ent.name)) continue;
    const path = join(dir, ent.name);
    if (ent.isDirectory()) walk(path, out);
    else if (TS_EXTENSIONS.has(extname(ent.name))) out.push(path);
  }
  return out;
}

function walkAll(dir, out = []) {
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    if (IGNORED_WALK_DIRS.has(ent.name)) continue;
    const path = join(dir, ent.name);
    if (ent.isDirectory()) walkAll(path, out);
    else out.push(path);
  }
  return out;
}

function stringValue(node) {
  if (!node) return undefined;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isTemplateExpression(node)) {
    // Keep the expression visible rather than pretending it is a fixed string.
    return node.getText();
  }
  return undefined;
}

function prop(obj, name) {
  return obj.properties.find(
    p => p.name && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) && p.name.text === name
  );
}

function propInit(obj, name) {
  const p = prop(obj, name);
  if (!p) return undefined;
  if (ts.isPropertyAssignment(p)) return p.initializer;
  if (ts.isShorthandPropertyAssignment(p)) return p.name;
  return undefined;
}

function objectFromExpr(expr, sf, seen = new Set()) {
  if (!expr) return undefined;
  if (
    ts.isSatisfiesExpression(expr) ||
    ts.isParenthesizedExpression(expr) ||
    ts.isAsExpression(expr) ||
    ts.isNonNullExpression(expr)
  ) {
    return objectFromExpr(expr.expression, sf, seen);
  }
  if (ts.isObjectLiteralExpression(expr)) return expr;
  if (ts.isCallExpression(expr) && ts.isIdentifier(expr.expression)) {
    const name = expr.expression.text;
    if (["definePlugin", "mergePluginFeatures", "Object.freeze"].includes(name)) {
      return objectFromExpr(expr.arguments[0], sf, seen);
    }
  }
  if (ts.isIdentifier(expr)) {
    if (seen.has(expr.text)) return undefined;
    seen.add(expr.text);
    for (const st of sf.statements) {
      if (!ts.isVariableStatement(st)) continue;
      for (const decl of st.declarationList.declarations) {
        if (ts.isIdentifier(decl.name) && decl.name.text === expr.text) {
          return objectFromExpr(decl.initializer, sf, seen);
        }
      }
    }
  }
  return undefined;
}

function findPluginObject(sf) {
  for (const st of sf.statements) {
    if (ts.isExportAssignment(st)) {
      const obj = objectFromExpr(st.expression, sf);
      if (obj) return obj;
    }
    if (ts.isVariableStatement(st)) {
      const exported = st.modifiers?.some(m => m.kind === ts.SyntaxKind.ExportKeyword);
      if (!exported) continue;
      for (const decl of st.declarationList.declarations) {
        if (ts.isIdentifier(decl.name) && decl.initializer) {
          const obj = objectFromExpr(decl.initializer, sf);
          if (obj) return obj;
        }
      }
    }
  }
  return undefined;
}

function authorsText(init) {
  if (!init) return [];
  const sf = init.getSourceFile();
  let node = init;
  if (ts.isIdentifier(node)) {
    const resolved = resolveVariableInit(node, sf);
    if (resolved) node = resolved;
  }
  if (!ts.isArrayLiteralExpression(node)) return [init.getText()];
  return node.elements.map(el => {
    const obj = objectFromExpr(el, sf);
    if (obj) {
      const name = propInit(obj, "name");
      return stringValue(name) ?? el.getText();
    }
    return stringValue(el) ?? el.getText();
  });
}

function resolveVariableInit(identifier, sf) {
  for (const st of sf.statements) {
    if (!ts.isVariableStatement(st)) continue;
    for (const decl of st.declarationList.declarations) {
      if (ts.isIdentifier(decl.name) && decl.name.text === identifier.text) return decl.initializer;
    }
  }
  return undefined;
}

function commandNames(obj, sf) {
  let init = propInit(obj, "commands");
  if (init && ts.isIdentifier(init)) init = resolveVariableInit(init, sf) ?? init;
  if (!init || !ts.isArrayLiteralExpression(init)) return [];
  const names = [];
  for (const el of init.elements) {
    const cmd = objectFromExpr(el, sf);
    if (!cmd) continue;
    const name = stringValue(propInit(cmd, "name"));
    if (name) names.push(name);
  }
  return names;
}

function collectImports(text) {
  const imports = [];
  for (const match of text.matchAll(/(?:from\s+|import\s*\(\s*|require\s*\(\s*)["']([^"']+)["']/g)) {
    imports.push(match[1]);
  }
  return [...new Set(imports)];
}

function makeFlags(allText, entryText, entryPath, obj) {
  const hasProp = name => !!(obj && prop(obj, name));
  const jsx = /\.tsx$/.test(entryPath ?? "") || /<[A-Z][A-Za-z0-9]*[\s/>]/.test(entryText);
  const react = /from\s+["']react["']|React\./.test(allText);
  const webpack = /@webpack|webpack\.|findByProps|findByCode|findByStoreName|findStore|waitForStore|mapMangledModule|mapSrc|waitForModule|findModule/.test(allText);
  const patches = hasProp("patches") || /Patcher\.|instead\(|after\(|before\(/.test(allText);
  const dom = /\b(document|window|HTMLElement|Element\.prototype|navigator\.|localStorage|sessionStorage|MutationObserver|ResizeObserver|IntersectionObserver|DOMParser|requestAnimationFrame|getComputedStyle|RTCPeerConnection|RTCSessionDescription|MediaStream|AudioContext|WebSocket)\b/.test(allText);
  const native = /MaltCordNative|VencordNative|@utils\/native|require\(["'](?:fs|path|child_process|electron)["']\)|\belectron\b|BdApi|IS_DISCORD_DESKTOP|IS_VESKTOP|PluginNative/.test(allText);
  const styleApi = /\?managed|managedStyle|enableStyle|disableStyle/.test(allText);
  const styleOnly = styleApi && !patches && !webpack && !jsx && !react && /@api\/Styles|\?managed|managedStyle/.test(allText) && !hasProp("commands");
  const commands = hasProp("commands") || /commands\s*:|RequiredMessageOption|findOption\(/.test(allText);
  const settings = hasProp("settings") || /definePluginSettings/.test(allText);
  const messageHook = /onBeforeMessageSend|addMessagePreSendListener|MessageSendListener/.test(allText);
  const fetchApi = /\bfetch\s*\(/.test(allText);
  const imports = collectImports(allText);
  return {
    jsx,
    react,
    webpack,
    patches,
    dom,
    native,
    styleOnly,
    commands,
    settings,
    messageHook,
    fetchApi,
    imports,
  };
}

function classify(row) {
  if (row.flags && row.id) {
    const key = `${row.set}/${row.dir}`;
    if (PORTED[key]) return "ported";
    if (UPSTREAM_EQUIVALENTS[key]) return "upstream-equivalent";
  }
  if (row.internal) return "internal";
  if (!row.id) return "unparsed";
  const f = row.flags;
  if (f.webpack || f.patches) return "blocked-webpack";
  if (f.jsx || f.react) return "blocked-react";
  if (f.dom || f.native) return "blocked-dom-native";
  if (f.styleOnly) return "needs-theme-rewrite";
  if (f.commands || f.messageHook || f.fetchApi) return "candidate-pure";
  return "needs-triage";
}

function analyzeTsSet(setName) {
  const base = join(maltcordRoot, "src", setName);
  if (!existsSync(base)) return [];
  const rows = [];
  for (const ent of readdirSync(base, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!ent.isDirectory()) continue;
    const dir = join(base, ent.name);
    const files = walk(dir);
    const allFiles = walkAll(dir);
    let entries = ["index.ts", "index.tsx", "index.js", "index.jsx"].map(f => join(dir, f)).filter(existsSync);
    if (!entries.length) {
      entries = files.filter(f => /^index\.(ts|tsx|js|jsx)$/.test(basename(f))).slice(0, 1);
    }
    const entry = entries[0] ?? null;
    let meta = null;
    let parseError = null;
    let entryText = "";
    if (entry) {
      entryText = readFileSync(entry, "utf8");
      const sf = ts.createSourceFile(entry, entryText, ts.ScriptTarget.Latest, true);
      const obj = findPluginObject(sf);
      if (obj) {
        const idNode = propInit(obj, "id");
        const nameNode = propInit(obj, "name");
        const descNode = propInit(obj, "description");
        const tagsNode = propInit(obj, "tags");
        const depsNode = propInit(obj, "dependencies");
        const authorsNode = propInit(obj, "authors");
        meta = {
          id: stringValue(idNode) ?? (idNode ? idNode.getText() : undefined) ?? stringValue(nameNode) ?? ent.name,
          name: stringValue(nameNode) ?? (nameNode ? nameNode.getText() : ent.name),
          description: stringValue(descNode) ?? (descNode ? descNode.getText() : ""),
          tags: tagsNode && ts.isArrayLiteralExpression(tagsNode) ? tagsNode.elements.map(stringValue).filter(Boolean) : [],
          dependencies: depsNode && ts.isArrayLiteralExpression(depsNode) ? depsNode.elements.map(stringValue).filter(Boolean) : [],
          authors: authorsText(authorsNode),
          commands: commandNames(obj, sf),
          keys: obj.properties.map(p => (p.name && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) ? p.name.text : "spread")),
        };
        meta._obj = obj;
      } else {
        parseError = "no exported plugin object";
      }
    } else {
      parseError = "no index entry";
    }
    const allText = files.map(f => readFileSync(f, "utf8")).join("\n");
    const flags = makeFlags(allText, entryText, entry, meta?._obj);
    if (meta) delete meta._obj;
    const lines = allText ? allText.split(/\r?\n/).length : 0;
    const row = {
      key: `${setName}/${ent.name}`,
      set: setName,
      dir: ent.name,
      entry: entry ? relative(maltcordRoot, entry).split(sep).join("/") : null,
      files: allFiles.length,
      lines,
      internal: ent.name.startsWith("_"),
      ...(meta ?? { id: null, name: ent.name, description: "", tags: [], dependencies: [], authors: [], commands: [], keys: [] }),
      parseError,
      flags,
    };
    rows.push(row);
  }
  return rows;
}

function analyzeBetterDiscord() {
  const base = join(maltcordRoot, "src", "Betterdiscordplugins");
  if (!existsSync(base)) return [];
  const rows = [];
  for (const ent of readdirSync(base, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!ent.isFile() || !ent.name.endsWith(".plugin.js")) continue;
    const path = join(base, ent.name);
    const text = readFileSync(path, "utf8");
    const header = name => text.match(new RegExp(`@${name}\\s+([^\\r\\n*]+)`))?.[1]?.trim();
    const dir = ent.name.replace(/\.plugin\.js$/, "");
    const row = {
      key: `Betterdiscordplugins/${dir}`,
      set: "Betterdiscordplugins",
      dir,
      entry: relative(maltcordRoot, path).split(sep).join("/"),
      files: 1,
      lines: text.split(/\r?\n/).length,
      internal: false,
      id: header("name") ?? dir,
      name: header("name") ?? dir,
      description: header("description") ?? "",
      tags: [],
      dependencies: [],
      authors: [header("author") ?? "unknown"],
      commands: [],
      keys: [],
      parseError: null,
      flags: (() => {
        const f = makeFlags(text, text, path, undefined);
        return {
          ...f,
          jsx: false,
          react: false,
          webpack: false,
          patches: false,
          dom: true,
          native: true,
          bdHeader: true,
        };
      })(),
    };
    rows.push(row);
  }
  return rows;
}

const rawRows = SETS.flatMap(set => (set.kind === "ts" ? analyzeTsSet(set.name) : analyzeBetterDiscord()));

// Duplicate ids are recorded on both rows so neither copy silently disappears.
const byId = new Map();
for (const row of rawRows) {
  if (!row.id) continue;
  const key = row.id;
  if (!byId.has(key)) byId.set(key, []);
  byId.get(key).push(row.key);
}
for (const row of rawRows) {
  if (row.id && byId.get(row.id).length > 1) row.duplicateOf = byId.get(row.id).filter(k => k !== row.key);
}

for (const row of rawRows) {
  const key = `${row.set}/${row.dir}`;
  row.status = classify(row);
  row.port = PORTED[key] ?? UPSTREAM_EQUIVALENTS[key] ?? null;
}

const statusOrder = [
  "ported",
  "upstream-equivalent",
  "candidate-pure",
  "needs-theme-rewrite",
  "needs-triage",
  "blocked-webpack",
  "blocked-react",
  "blocked-dom-native",
  "unparsed",
  "internal",
];
const statusRank = Object.fromEntries(statusOrder.map((s, i) => [s, i]));
rawRows.sort((a, b) => {
  const rank = statusRank[a.status] - statusRank[b.status];
  if (rank) return rank;
  const setRank = SETS.findIndex(s => s.name === a.set) - SETS.findIndex(s => s.name === b.set);
  return setRank || a.dir.localeCompare(b.dir);
});

const parsed = rawRows.filter(r => r.id && r.status !== "internal");
const duplicates = [...byId.entries()].filter(([, keys]) => keys.length > 1);
const countsBy = keyFn => {
  const out = {};
  for (const row of rawRows) {
    const key = keyFn(row);
    out[key] = (out[key] ?? 0) + 1;
  }
  return out;
};
const summary = {
  directories: rawRows.filter(r => r.set !== "Betterdiscordplugins").length,
  betterDiscordFiles: rawRows.filter(r => r.set === "Betterdiscordplugins").length,
  entries: rawRows.length,
  withMetadata: rawRows.filter(r => r.id).length,
  internal: rawRows.filter(r => r.internal).length,
  unparsed: rawRows.filter(r => !r.id && !r.internal).length,
  uniqueIds: byId.size,
  duplicateIdGroups: duplicates.length,
  bySet: countsBy(r => r.set),
  byStatus: Object.fromEntries(statusOrder.map(s => [s, rawRows.filter(r => r.status === s).length])),
};
const inventory = {
  project: "MaltCord",
  sourceSnapshot: snapshot,
  generatedBy: "scripts/maltcord/inventory.mjs",
  statusOrder,
  ported: PORTED,
  upstreamEquivalents: UPSTREAM_EQUIVALENTS,
  summary,
  duplicates: duplicates.map(([id, keys]) => ({ id, keys })),
  plugins: rawRows,
};

const docsDir = join(repoRoot, "docs", "maltcord");
mkdirSync(docsDir, { recursive: true });
writeFileSync(join(docsDir, "inventory.json"), JSON.stringify(inventory, null, 2) + "\n");

const esc = value => String(value ?? "").replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
const desc = row => esc(row.description).replace(/\s+/g, " ").trim();
const fmtList = (items, empty = "-") => (items.length ? items.map(esc).join(", ") : empty);
const statusText = {
  ported: "ported",
  "upstream-equivalent": "covered by an existing Maltbird plugin",
  "candidate-pure": "candidate (no webpack, React, JSX or DOM found)",
  "needs-theme-rewrite": "CSS-only in MaltCord; needs a Phoenix theme rewrite",
  "needs-triage": "needs triage",
  "blocked-webpack": "blocked on webpack/patcher internals",
  "blocked-react": "blocked on React UI",
  "blocked-dom-native": "blocked on DOM, Electron or native APIs",
  unparsed: "no plugin entry found",
  internal: "internal helper, not a plugin",
};
const reasonFor = row => {
  if (row.parseError) return row.parseError;
  if (row.status === "ported") return `Maltbird plugin: \`${row.port}\``;
  if (row.status === "upstream-equivalent") return `Existing Maltbird plugin covers this: \`${row.port}\``;
  if (row.status === "internal") return "underscore-prefixed source folder";
  const f = row.flags ?? {};
  const hits = [];
  if (f.webpack || f.patches) hits.push("webpack/patcher");
  if (f.jsx || f.react) hits.push("React/JSX");
  if (f.dom) hits.push("DOM");
  if (f.native) hits.push("Electron/native");
  if (f.styleOnly) hits.push("CSS only");
  if (f.commands) hits.push("commands");
  if (f.messageHook) hits.push("message hook");
  if (f.fetchApi) hits.push("fetch");
  if (f.settings) hits.push("settings");
  return hits.length ? hits.join(", ") : "no obvious API use";
};

const lines = [];
lines.push("# MaltCord plugin inventory and port tracker");
lines.push("");
lines.push("Generated by `scripts/maltcord/inventory.mjs` from the MaltCord source tree. Do not edit by hand; rerun the script after changing a plugin or a port mapping.");
lines.push("");
lines.push(`- MaltCord snapshot: \`${esc(snapshot)}\``);
lines.push("- Machine-readable copy: [`inventory.json`](inventory.json)");
lines.push("- Port notes and test scope: [`PROVENANCE.md`](PROVENANCE.md)");
lines.push("- API mapping and gaps: [`API-COMPATIBILITY.md`](API-COMPATIBILITY.md)");
lines.push("");
lines.push("## What is counted");
lines.push("");
lines.push("MaltCord ships plugin folders in `src/plugins`, `src/equicordplugins` and `src/testcordplugins`, plus standalone BetterDiscord `.plugin.js` files. The inventory walks every folder, including underscore-prefixed internal helpers and folders without an `index` entry, so nothing is hidden by the count.");
lines.push("");
lines.push("`candidate-pure` is only a triage label. It means the source has no webpack lookup, patcher call, React/JSX, DOM or Electron/native use in the scanned text. It still needs a hand-written Phoenix port and tests before `ported` is truthful.");
lines.push("");
lines.push("## Summary");
lines.push("");
lines.push(`- Plugin folders scanned: **${summary.directories}**`);
lines.push(`- BetterDiscord plugin files scanned: **${summary.betterDiscordFiles}**`);
lines.push(`- Entries with plugin metadata: **${summary.withMetadata}**`);
lines.push(`- Unique plugin ids: **${summary.uniqueIds}** across **${summary.duplicateIdGroups}** duplicate-id groups`);
lines.push(`- Ported to Maltbird from MaltCord: **${summary.byStatus.ported}**`);
lines.push(`- Covered by an existing Maltbird plugin: **${summary.byStatus["upstream-equivalent"]}**`);
lines.push("");
lines.push("| Status | Entries | Meaning |");
lines.push("|---|---:|---|");
for (const status of statusOrder) {
  lines.push(`| \`${status}\` | ${summary.byStatus[status]} | ${statusText[status]} |`);
}
lines.push("");
lines.push("| Source set | Entries |");
lines.push("|---|---:|");
for (const set of SETS) lines.push(`| \`${set.name}\` | ${summary.bySet[set.name] ?? 0} |`);
lines.push("");
lines.push("## Ported plugins and existing equivalents");
lines.push("");
lines.push("| Status | Maltbird plugin | MaltCord source | Plugin id |");
lines.push("|---|---|---|---|");
for (const row of rawRows.filter(r => r.status === "ported" || r.status === "upstream-equivalent")) {
  lines.push(`| \`${row.status}\` | \`${esc(row.port)}\` | \`${esc(row.entry)}\` | \`${esc(row.id)}\` |`);
}
lines.push("");
for (const status of statusOrder) {
  const rows = rawRows.filter(r => r.status === status);
  if (!rows.length) continue;
  lines.push(`## ${statusText[status][0].toUpperCase()}${statusText[status].slice(1)} (${rows.length})`);
  lines.push("");
  lines.push("| Source | Plugin id | Name | Author(s) | Commands | Reason / signals | Description |");
  lines.push("|---|---|---|---|---|---|---|");
  for (const row of rows) {
    const commands = row.commands?.length ? row.commands.map(c => `/${c}`).join(", ") : "-";
    const id = row.id ? `\`${esc(row.id)}\`` : "-";
    const source = `\`${esc(row.set)}/${esc(row.dir)}\``;
    const name = esc(row.name);
    const authors = fmtList(row.authors ?? []);
    const why = esc(reasonFor(row));
    let notes = why;
    if (row.duplicateOf?.length) notes += `; duplicate id with ${row.duplicateOf.map(k => `\`${esc(k)}\``).join(", ")}`;
    lines.push(`| ${source} | ${id} | ${name} | ${authors} | ${esc(commands)} | ${notes} | ${desc(row)} |`);
  }
  lines.push("");
}
lines.push("## Duplicate plugin ids");
lines.push("");
if (!duplicates.length) {
  lines.push("None.");
} else {
  lines.push("MaltCord merges or aliases some of these at build time. A Maltbird port must name which source folder it follows.");
  lines.push("");
  lines.push("| Plugin id | Source folders |");
  lines.push("|---|---|");
  for (const [id, keys] of duplicates) lines.push(`| \`${esc(id)}\` | ${keys.map(k => `\`${esc(k)}\``).join(", ")} |`);
}
lines.push("");
lines.push("## Unparsed and internal entries");
lines.push("");
lines.push("These entries are kept in the table above and are not counted as plugins that still need a feature port.");
lines.push("");
for (const row of rawRows.filter(r => r.status === "unparsed" || r.status === "internal")) {
  const why = row.parseError ?? "internal helper";
  lines.push(`- \`${row.set}/${row.dir}\`: ${why}${row.entry ? ` (\`${row.entry}\`)` : ""}`);
}
lines.push("");
lines.push("## Keeping the tracker current");
lines.push("");
lines.push("1. Add or update `plugins/<name>/manifest.ts` and `plugins/<name>/src/index.ts`.");
lines.push("2. Add the source folder to `PORTED` at the top of `scripts/maltcord/inventory.mjs`.");
lines.push("3. Rerun the script against the pinned MaltCord checkout and copy `inventory.json` and `INVENTORY.md` into the commit.");
lines.push("4. Only move an entry to `ported` when its behavior and tests exist. Do not mark a plugin ported because it was merely listed.");
lines.push("");
writeFileSync(join(docsDir, "INVENTORY.md"), lines.join("\n"));

console.log(`scanned ${summary.entries} entries (${summary.directories} folders, ${summary.betterDiscordFiles} BetterDiscord files)`);
console.log(`status: ${JSON.stringify(summary.byStatus)}`);
console.log(`wrote docs/maltcord/INVENTORY.md and docs/maltcord/inventory.json`);
