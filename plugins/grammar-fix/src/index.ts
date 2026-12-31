/*
 * Adapted from MaltCord's src/testcordplugins/grammarFix/index.ts for the Phoenix plugin API.
 * Copyright (c) 2025 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

const DICTIONARY_URL =
  "https://raw.githubusercontent.com/wont-stream/dictionary/6b9d2f06a1d89103fb7249f41de4db6811e3d374/index.min.json";

const settings = phoenix.settings.define({
  autoCapitalization: {
    title: "Auto capitalization",
    description: "Auto Capitalization to the first letter",
    type: "switch",
    default: false,
  },
  autoPunctuation: {
    title: "Auto punctuation",
    description: "Auto Punctuation at the end of a sentence",
    type: "switch",
    default: false,
  },
  autoWordReplacement: {
    title: "Auto word replacement",
    description: "Auto Capitalizes the first letter",
    type: "switch",
    default: false,
  },
});

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function processMessage(content: string, dictionary: Record<string, string>): string {
  let out = content.trim();
  if (!out.includes("```") && /\w/.test(out.charAt(0))) {
    if (settings.autoWordReplacement) {
      const keys = Object.keys(dictionary);
      if (keys.length) {
        const re = new RegExp(
          `(^|(?<=[^A-Z0-9]+))(${keys.map(escapeRegExp).join("|")})((?=[^A-Z0-9]+)|$)`,
          "gi"
        );
        out = out.replace(re, match => dictionary[match.toLowerCase()] || match);
      }
    }

    if (settings.autoPunctuation) {
      if (/[A-Z0-9]/i.test(out.charAt(out.length - 1))) {
        if (!out.startsWith("http", out.lastIndexOf(" ") + 1)) out += ".";
      }
    }

    if (settings.autoCapitalization) {
      out = out.replace(/([.!?])\s*(\w)/g, match => match.toUpperCase());
      if (!out.startsWith("http")) {
        out = out.charAt(0).toUpperCase() + out.slice(1);
      }
    }
  }
  return out;
}

let stopped = false;
let removeHook: (() => void) | null = null;

phoenix.onUnload(() => {
  stopped = true;
  if (removeHook) {
    removeHook();
    removeHook = null;
  }
});

(async () => {
  try {
    const response = await phoenix.fetch(DICTIONARY_URL);
    if (!response.ok) throw new Error(`dictionary request failed with ${response.status}`);
    const dictionary = response.json<Record<string, string>>();
    if (stopped || !dictionary || typeof dictionary !== "object") return;
    removeHook = phoenix.messages.onSend(text => processMessage(text, dictionary));
  } catch (err) {
    if (!stopped) phoenix.log.error(`grammar-fix: could not load dictionary: ${String(err)}`);
  }
})();
