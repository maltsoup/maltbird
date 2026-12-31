/*
 * Adapted from MaltCord's src/testcordplugins/safeNumbers/index.tsx for the Phoenix plugin API.
 * Copyright (c) 2025 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

const DIGIT_MAP: Record<string, string> = {
  "0": "\u{1d7f6}",
  "1": "\u{1d7f7}",
  "2": "\u{1d7f8}",
  "3": "\u{1d7f9}",
  "4": "\u{1d7fa}",
  "5": "\u{1d7fb}",
  "6": "\u{1d7fc}",
  "7": "\u{1d7fd}",
  "8": "\u{1d7fe}",
  "9": "\u{1d7ff}",
};

function replaceDigits(content: string): string {
  const parts: string[] = [];
  let lastIndex = 0;

  const combinedRegex = /<[^>]+>|https?:\/\/[^\s<>"{}|\\^`[\]]+/g;
  let match;
  while ((match = combinedRegex.exec(content)) !== null) {
    if (match.index > lastIndex) {
      parts.push(content.slice(lastIndex, match.index).replace(/\d/g, d => DIGIT_MAP[d] ?? d));
    }
    parts.push(match[0]);
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < content.length) {
    parts.push(content.slice(lastIndex).replace(/\d/g, d => DIGIT_MAP[d] ?? d));
  }

  return parts.join("");
}

let headerButton: any = null;

function updateHeaderButton(): void {
  if (!headerButton) return;
  headerButton.update({ label: settings.isActive ? "SafeNumbers: ON" : "SafeNumbers: OFF" });
}

const settings = phoenix.settings.define({
  isActive: {
    title: "Safe numbers",
    description: "Toggle safe numbers replacement on or off",
    type: "switch",
    default: true,
    onChange() {
      updateHeaderButton();
    },
  },
});

headerButton = phoenix.ui.addHeaderButton({
  icon: "res://ic_mana_panel_open",
  label: settings.isActive ? "SafeNumbers: ON" : "SafeNumbers: OFF",
  onPress() {
    settings.isActive = !settings.isActive;
    updateHeaderButton();
  },
});

const offSend = phoenix.messages.onSend(text => (settings.isActive ? replaceDigits(text) : text));

const offRequest = phoenix.discord.onRequest({ method: "PATCH", pathIncludes: "/messages/" }, req => {
  if (!settings.isActive) return;
  const path = req.path.split("?")[0];
  if (!/^\/channels\/[^/]+\/messages\/[^/]+\/?$/.test(path)) return;
  const body = req.json<Record<string, unknown>>();
  if (!body || typeof body.content !== "string") return;
  const content = replaceDigits(body.content);
  if (content === body.content) return;
  return { body: { ...body, content } };
});

phoenix.onUnload(() => {
  offSend();
  offRequest();
  if (headerButton) headerButton();
});
