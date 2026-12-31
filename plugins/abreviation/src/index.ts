/*
 * Adapted from MaltCord's src/testcordplugins/abreviation/index.tsx for the Phoenix plugin API.
 * Copyright (c) 2025 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

let shortcutRemover: (() => void) | null = null;
let isPluginActive = true;

function log(message: string, level: "info" | "warn" | "error" = "info"): void {
  const line = `[Abbreviation ${new Date().toLocaleTimeString()}] ${message}`;
  if (level === "warn") phoenix.log.warn(line);
  else if (level === "error") phoenix.log.error(line);
  else phoenix.log.info(line);
}

function debugLog(message: string): void {
  if (settings.debugMode) log(`\u{1f50d} ${message}`, "info");
}

function parseKeybind(keybind: string): { ctrl: boolean; shift: boolean; alt: boolean; key: string } {
  const parts = keybind.toLowerCase().split("+");
  const result = { ctrl: false, shift: false, alt: false, key: "" };

  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed === "ctrl" || trimmed === "control") {
      result.ctrl = true;
    } else if (trimmed === "shift") {
      result.shift = true;
    } else if (trimmed === "alt") {
      result.alt = true;
    } else {
      result.key = trimmed;
    }
  }

  return result;
}

function togglePlugin(): void {
  isPluginActive = !isPluginActive;

  const status = isPluginActive ? "enabled" : "disabled";
  const emoji = isPluginActive ? "\u2705" : "\u274c";

  log(`${emoji} Plugin ${status} via keybind`);

  if (settings.showToggleNotification) {
    phoenix.ui.notify({
      title: `${emoji} Abbreviation ${status}`,
      body: isPluginActive
        ? "Abbreviations will be expanded"
        : "Abbreviations will no longer be expanded",
    });
  }
}

function registerShortcut(): void {
  if (shortcutRemover) {
    shortcutRemover();
    shortcutRemover = null;
  }

  if (typeof phoenix.ui.addShortcut !== "function") {
    phoenix.log.warn("abbreviation: keyboard shortcuts are unavailable on this build");
    return;
  }

  const keybind = parseKeybind(settings.toggleKeybind || "");
  if (!keybind.key) {
    phoenix.log.warn("abbreviation: toggle keybind has no key");
    return;
  }
  if (!keybind.ctrl && !keybind.alt) {
    phoenix.log.warn("abbreviation: toggle keybind needs ctrl or alt");
    return;
  }

  try {
    shortcutRemover = phoenix.ui.addShortcut({
      key: keybind.key,
      ctrl: keybind.ctrl,
      shift: keybind.shift,
      alt: keybind.alt,
      run: togglePlugin,
    });
  } catch (error) {
    phoenix.log.warn(`abbreviation: invalid toggle keybind: ${String(error)}`);
  }
}

function parseAbbreviations(abbreviationsString: string): Map<string, string> {
  const abbrevMap = new Map<string, string>();
  if (!abbreviationsString.trim()) return abbrevMap;

  for (const pair of abbreviationsString.split("|")) {
    const [abbrev, expansion] = pair.split("=");
    if (abbrev && expansion) {
      const key = settings.caseSensitive ? abbrev.trim() : abbrev.trim().toLowerCase();
      abbrevMap.set(key, expansion.trim());
    }
  }

  return abbrevMap;
}

function getAllAbbreviations(): Map<string, string> {
  const defaultAbbrevs = parseAbbreviations(settings.abbreviations);
  const customAbbrevs = parseAbbreviations(settings.customAbbreviations);
  return new Map([...defaultAbbrevs, ...customAbbrevs]);
}

function expandAbbreviations(text: string): {
  newText: string;
  expansions: Array<{ abbrev: string; expansion: string }>;
} {
  if (!text.trim()) return { newText: text, expansions: [] };

  const abbreviations = getAllAbbreviations();
  const expansions: Array<{ abbrev: string; expansion: string }> = [];
  const words = text.split(/(\s+)/);

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    if (/^\s+$/.test(word)) continue;

    const cleanWord = word.replace(/[^\w]/g, "");
    if (!cleanWord) continue;

    const searchKey = settings.caseSensitive ? cleanWord : cleanWord.toLowerCase();
    const expansion = abbreviations.get(searchKey);
    if (expansion) {
      const punctuation = word.replace(cleanWord, "");
      words[i] = expansion + punctuation;
      expansions.push({ abbrev: cleanWord, expansion });
      debugLog(`Expansion found: "${cleanWord}" \u2192 "${expansion}"`);
    }
  }

  return { newText: words.join(""), expansions };
}

const settings = phoenix.settings.define({
  isEnabled: {
    title: "Enabled",
    description: "Enable the abbreviation plugin",
    type: "switch",
    default: true,
  },
  showNotifications: {
    title: "Show notifications",
    description: "Show notifications during expansion",
    type: "switch",
    default: false,
  },
  caseSensitive: {
    title: "Case sensitive",
    description: "Respect abbreviation case",
    type: "switch",
    default: false,
  },
  debugMode: {
    title: "Debug mode",
    description: "Log detailed expansion information",
    type: "switch",
    default: false,
  },
  toggleKeybind: {
    title: "Toggle keybind",
    description: "Keyboard shortcut to enable or disable expansions while Discord is focused (for example ctrl+shift+a)",
    type: "text",
    default: "ctrl+shift+a",
    onChange() {
      registerShortcut();
    },
  },
  showToggleNotification: {
    title: "Toggle notification",
    description: "Show a notification when toggling via keybind",
    type: "switch",
    default: true,
  },
  abbreviations: {
    title: "Abbreviations",
    description: "Abbreviations (format: abbrev1=full text1|abbrev2=full text2)",
    type: "text",
    default:
      "btw=by the way|omg=oh my god|brb=be right back|afk=away from keyboard|imo=in my opinion|tbh=to be honest|lol=laughing out loud|wtf=what the f*ck|nvm=never mind|thx=thanks|pls=please|u=you|ur=your|bc=because|rn=right now|irl=in real life|fyi=for your information|asap=as soon as possible|ttyl=talk to you later|gtg=got to go|idk=I don't know|ikr=I know right|smh=shaking my head|dm=direct message|gm=good morning|gn=good night|gl=good luck|hf=have fun|wp=well played|gg=good game|ez=easy|op=overpowered|nerf=reduce power|buff=increase power|meta=most effective tactics available",
  },
  customAbbreviations: {
    title: "Custom abbreviations",
    description: "Custom abbreviations (same format as above), overriding the defaults",
    type: "text",
    default: "",
  },
});

isPluginActive = settings.isEnabled;
registerShortcut();

const initialAbbreviations = getAllAbbreviations();
log(`\u{1f680} Abbreviation plugin started`);
log(`\u{1f4da} ${initialAbbreviations.size} abbreviations loaded`);
log(`\u2328\ufe0f Keybind configured: ${settings.toggleKeybind}`);
debugLog(`Debug mode: ${settings.debugMode ? "ENABLED" : "DISABLED"}`);

if (settings.showNotifications) {
  phoenix.ui.notify({
    title: "\u{1f4dd} Abbreviation enabled",
    body: `${initialAbbreviations.size} abbreviations available. Toggle: ${settings.toggleKeybind}`,
  });
}

const offSend = phoenix.messages.onSend(text => {
  if (!settings.isEnabled || !isPluginActive) return text;
  if (!text || !text.trim()) return text;

  const { newText, expansions } = expandAbbreviations(text);
  if (expansions.length > 0) {
    log(`\u2728 ${expansions.length} expansion(s) performed`);
    for (const { abbrev, expansion } of expansions) {
      log(`   "${abbrev}" \u2192 "${expansion}"`);
    }
    if (settings.showNotifications) {
      const expansionText = expansions.map(e => `"${e.abbrev}" \u2192 "${e.expansion}"`).join(", ");
      phoenix.ui.notify({
        title: "\u{1f4dd} Abbreviation",
        body: `Expansions: ${expansionText}`,
      });
    }
  }
  return newText;
});

phoenix.onUnload(() => {
  log("\u{1f6d1} Abbreviation plugin stopped");
  offSend();
  if (shortcutRemover) {
    shortcutRemover();
    shortcutRemover = null;
  }
  if (settings.showNotifications) {
    phoenix.ui.notify({
      title: "\u{1f4dd} Abbreviation disabled",
      body: "Plugin stopped",
    });
  }
});
