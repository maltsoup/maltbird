/*
 * Window privacy for Phoenix / Maltbird.
 * Lets the user choose top-level windows that Discord screen share and other
 * Windows screen capture should not see (SetWindowDisplayAffinity with
 * WDA_EXCLUDEFROMCAPTURE = 0x11). The native helper is required because
 * Windows only lets a process set the affinity of its own windows.
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

const NATIVE_URL =
  "https://raw.githubusercontent.com/maltsoup/maltbird/main/plugins/window-privacy/native/window-privacy.dll";
const NATIVE_SHA256 =
  "427686973BB4C06C2ADA522B100E19AE55BA10613DEB60E4D1279AA983816431";
const STORAGE_KEY = "windows";
const MAX_PICKER_ROWS = 30;

interface WindowRow {
  hwnd: string;
  pid: number;
  excluded: boolean;
  tracked: boolean;
  affinity: number;
  exe: string;
  cls: string;
  title: string;
}

interface SavedWindow {
  hwnd: string;
  pid: number;
  exe: string;
  title: string;
}

interface ApplyResult {
  hwnd: string;
  ok: boolean;
  code: number;
  message: string;
}

let libraryId: number | null = null;
let loadPromise: Promise<number> | null = null;

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function toast(text: string): void {
  try {
    phoenix.ui.toast(text);
  } catch (error) {
    console.warn("[window-privacy]", text, error);
  }
}

function unescapeField(value: string): string {
  let out = "";
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (ch !== "\\") {
      out += ch;
      continue;
    }
    i++;
    const next = value[i];
    if (next === "t") out += "\t";
    else if (next === "n") out += "\n";
    else if (next === "r") out += "\r";
    else if (next === "\\") out += "\\";
    else out += next ?? "";
  }
  return out;
}

function parseRows(text: string): WindowRow[] {
  const rows: WindowRow[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
    if (!line) continue;
    const fields = line.split("\t");
    if (fields.length < 8) continue;
    const [hwnd, pid, excluded, tracked, affinity, exe, cls, ...titleParts] =
      fields;
    const parsedPid = Number(pid);
    if (!hwnd || !Number.isFinite(parsedPid)) continue;
    rows.push({
      hwnd,
      pid: parsedPid,
      excluded: excluded === "1",
      tracked: tracked === "1",
      affinity: Number(affinity) || 0,
      exe: unescapeField(exe),
      cls: unescapeField(cls),
      title: unescapeField(titleParts.join("\t")),
    });
  }
  return rows;
}

function parseApply(text: string): ApplyResult[] {
  const results: ApplyResult[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
    if (!line) continue;
    const fields = line.split("\t");
    const head = fields[0] || "";
    if (head.startsWith("OK ")) {
      results.push({
        hwnd: head.slice(3).trim(),
        ok: true,
        code: 0,
        message: "",
      });
    } else if (head.startsWith("ERR ")) {
      results.push({
        hwnd: head.slice(4).trim(),
        ok: false,
        code: Number(fields[1]) || 0,
        message: unescapeField(fields[2] || "Unknown error"),
      });
    }
  }
  return results;
}

function loadSaved(): SavedWindow[] {
  const raw = phoenix.storage.get<unknown>(STORAGE_KEY);
  if (!Array.isArray(raw)) return [];
  const out: SavedWindow[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    if (typeof row.hwnd !== "string" || typeof row.pid !== "number") continue;
    out.push({
      hwnd: row.hwnd,
      pid: row.pid,
      exe: typeof row.exe === "string" ? row.exe : "",
      title: typeof row.title === "string" ? row.title : "",
    });
  }
  return out;
}

function saveSaved(list: SavedWindow[]): void {
  phoenix.storage.set(STORAGE_KEY, list);
}

function remember(row: WindowRow, hide: boolean): void {
  const rest = loadSaved().filter((item) => item.hwnd !== row.hwnd);
  if (hide) {
    rest.push({
      hwnd: row.hwnd,
      pid: row.pid,
      exe: row.exe,
      title: row.title,
    });
  }
  saveSaved(rest);
}

function nativeCall(name: string, arg = ""): string {
  if (libraryId === null) {
    throw new Error("Native helper is not loaded yet.");
  }
  const native = phoenix.native;
  if (!native) {
    throw new Error("Native access is not allowed for this plugin.");
  }
  const reply = native.call(libraryId, name, arg);
  if (typeof reply !== "string") {
    throw new Error("Native helper returned no data.");
  }
  return reply;
}

function ensureNative(): Promise<number> {
  if (libraryId !== null) return Promise.resolve(libraryId);
  const native = phoenix.native;
  if (!native) {
    return Promise.reject(
      new Error(
        "Native access is not allowed yet. Accept the native-code prompt for Window privacy, then try again."
      )
    );
  }
  if (!loadPromise) {
    loadPromise = native
      .load(NATIVE_URL, NATIVE_SHA256)
      .then((id) => {
        libraryId = id;
        try {
          reapplySaved();
        } catch (error) {
          console.warn("[window-privacy] reapply failed", error);
        }
        return id;
      })
      .catch((error) => {
        loadPromise = null;
        throw error;
      });
  }
  return loadPromise;
}

function reapplySaved(): void {
  const saved = loadSaved();
  if (!saved.length) return;
  const rows = parseRows(nativeCall("list"));
  const byHwnd = new Map<string, WindowRow>();
  for (const row of rows) byHwnd.set(row.hwnd, row);
  const matched: SavedWindow[] = [];
  for (const item of saved) {
    const row = byHwnd.get(item.hwnd);
    if (!row) continue;
    if (row.pid !== item.pid) continue;
    if (item.exe && row.exe && item.exe !== row.exe) continue;
    matched.push(item);
  }
  if (!matched.length) {
    saveSaved([]);
    return;
  }
  const reply = nativeCall(
    "apply",
    "exclude " + matched.map((item) => item.hwnd).join(" ")
  );
  const results = parseApply(reply);
  const ok = new Set(
    results.filter((result) => result.ok).map((result) => result.hwnd)
  );
  const next: SavedWindow[] = [];
  for (const item of matched) {
    if (!ok.has(item.hwnd)) continue;
    const row = byHwnd.get(item.hwnd)!;
    next.push({
      hwnd: item.hwnd,
      pid: row.pid,
      exe: row.exe || item.exe,
      title: row.title || item.title,
    });
  }
  saveSaved(next);
}

function clip(value: string, max: number): string {
  const flat = value.replace(/\s+/g, " ").trim();
  return flat.length > max ? flat.slice(0, max - 1) + "..." : flat;
}

function displayName(row: Pick<WindowRow, "exe" | "title" | "cls" | "pid">): string {
  const title = row.title || row.cls || "Untitled window";
  const app = row.exe || `pid ${row.pid}`;
  return `${app} - ${title}`;
}

function pickerLabel(row: WindowRow): string {
  const state = row.tracked
    ? "[hidden] "
    : row.excluded
      ? "[excluded] "
      : "";
  return clip(state + displayName(row), 96);
}

function sortRows(rows: WindowRow[], hiddenFirst: boolean): WindowRow[] {
  return rows.slice().sort((a, b) => {
    if (hiddenFirst) {
      const aHidden = a.tracked || a.excluded ? 0 : 1;
      const bHidden = b.tracked || b.excluded ? 0 : 1;
      if (aHidden !== bHidden) return aHidden - bHidden;
    }
    const aKey = (a.exe || "").toLowerCase() + "\u0000" + (a.title || a.cls).toLowerCase();
    const bKey = (b.exe || "").toLowerCase() + "\u0000" + (b.title || b.cls).toLowerCase();
    if (aKey < bKey) return -1;
    if (aKey > bKey) return 1;
    return a.hwnd.localeCompare(b.hwnd);
  });
}

function restoreAll(): { restored: number; failures: ApplyResult[] } {
  const results = parseApply(nativeCall("clear"));
  const failures = results.filter((result) => !result.ok);
  const failed = new Set(failures.map((result) => result.hwnd));
  const remaining = loadSaved().filter((item) => failed.has(item.hwnd));
  saveSaved(remaining);
  return {
    restored: results.filter((result) => result.ok).length,
    failures,
  };
}

async function openPicker(): Promise<void> {
  try {
    await ensureNative();
  } catch (error) {
    toast(`Window privacy: ${errorText(error)}`);
    return;
  }

  for (;;) {
    let rows: WindowRow[];
    try {
      rows = parseRows(nativeCall("list"));
    } catch (error) {
      toast(`Window privacy: ${errorText(error)}`);
      return;
    }
    const hidden = rows.filter((row) => row.tracked || row.excluded);
    const sorted = sortRows(rows, true);
    const shown = sorted.slice(0, MAX_PICKER_ROWS);
    const choices: { label: string; danger?: boolean }[] = [];
    const targets: (WindowRow | "clear" | "done")[] = [];

    if (hidden.length > 0) {
      choices.push({ label: `Show all (${hidden.length} hidden)` });
      targets.push("clear");
    }
    for (const row of shown) {
      choices.push({ label: pickerLabel(row) });
      targets.push(row);
    }
    choices.push({ label: "Done" });
    targets.push("done");

    let pick: number;
    try {
      pick = await phoenix.ui.choose({
        title: `Hide windows from screen share (${hidden.length} hidden)`,
        options: choices,
      });
    } catch (error) {
      toast(`Window privacy: ${errorText(error)}`);
      return;
    }
    if (pick < 0) return;
    const target = targets[pick];
    if (!target || target === "done") return;

    if (target === "clear") {
      try {
        const outcome = restoreAll();
        if (outcome.failures.length) {
          toast(
            `Restored ${outcome.restored}, failed ${outcome.failures.length}: ${outcome.failures[0].message}`
          );
        } else {
          toast(`Restored ${outcome.restored} window(s).`);
        }
      } catch (error) {
        toast(`Window privacy: ${errorText(error)}`);
        return;
      }
      continue;
    }

    const row = target;
    const hide = !row.tracked;
    let result: ApplyResult | undefined;
    try {
      const reply = nativeCall("apply", `${hide ? "exclude" : "include"} ${row.hwnd}`);
      result = parseApply(reply)[0];
    } catch (error) {
      toast(`Window privacy: ${errorText(error)}`);
      return;
    }
    if (result?.ok) {
      remember(row, hide);
      toast(
        hide
          ? `Hidden from capture: ${displayName(row)}`
          : `Restored: ${displayName(row)}`
      );
    } else {
      toast(
        `Could not ${hide ? "hide" : "restore"} ${clip(displayName(row), 48)}: ${
          result?.message || "Unknown error"
        }`
      );
    }
  }
}

async function commandStatus(ctx: Phoenix.UiContext): Promise<void> {
  try {
    await ensureNative();
  } catch (error) {
    ctx.reply(`Window privacy: ${errorText(error)}`);
    return;
  }
  try {
    const rows = parseRows(nativeCall("list"));
    const hidden = rows.filter((row) => row.tracked);
    if (!hidden.length) {
      ctx.reply("Window privacy: no windows are hidden.");
      return;
    }
    const lines = hidden.map((row) => `- ${displayName(row)}`);
    ctx.reply(`Window privacy: hiding ${hidden.length} window(s) from capture:\n${lines.join("\n")}`);
  } catch (error) {
    ctx.reply(`Window privacy: ${errorText(error)}`);
  }
}

async function commandClear(ctx: Phoenix.UiContext): Promise<void> {
  try {
    await ensureNative();
  } catch (error) {
    ctx.reply(`Window privacy: ${errorText(error)}`);
    return;
  }
  try {
    const outcome = restoreAll();
    if (!outcome.restored && !outcome.failures.length) {
      ctx.reply("Window privacy: no windows were hidden.");
      return;
    }
    const failed = outcome.failures.map(
      (item) => `${item.hwnd} (${item.message})`
    );
    ctx.reply(
      `Window privacy: restored ${outcome.restored} window(s).` +
        (failed.length ? `\nFailed: ${failed.join(", ")}` : "")
    );
  } catch (error) {
    ctx.reply(`Window privacy: ${errorText(error)}`);
  }
}

phoenix.commands.register({
  name: "windowprivacy",
  description: "Hide selected windows from screen capture and Discord screen share",
  subcommands: [
    { name: "pick", description: "Choose windows to hide or show" },
    { name: "status", description: "Show windows currently hidden" },
    { name: "clear", description: "Show all hidden windows again" },
  ],
  async execute(args, ctx) {
    const first = args.trim().split(/\s+/)[0]?.toLowerCase() || "";
    const sub = (ctx.subcommand?.[0] || first || "pick").toLowerCase();
    if (sub === "status") {
      await commandStatus(ctx);
      return;
    }
    if (sub === "clear") {
      await commandClear(ctx);
      return;
    }
    if (sub === "pick") {
      try {
        await ensureNative();
      } catch (error) {
        ctx.reply(`Window privacy: ${errorText(error)}`);
        return;
      }
      await openPicker();
      return;
    }
    ctx.reply("Usage: /windowprivacy pick | status | clear");
  },
});

const removeHeaderButton = phoenix.ui.addHeaderButton({
  icon: "res://ic_mana_panel_open",
  label: "Window privacy: hide windows from screen share",
  onPress() {
    void openPicker();
  },
});

phoenix.onUnload(() => {
  removeHeaderButton();
  try {
    if (libraryId !== null) nativeCall("clear");
  } catch (error) {
    console.warn("[window-privacy] unload restore failed", error);
  }
});

if (phoenix.native) {
  ensureNative().catch((error) => {
    console.warn("[window-privacy] native load failed", error);
  });
}
