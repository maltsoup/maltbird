/*
 * Adapted from MaltCord's src/testcordplugins/autoVaporwave/index.ts for the Phoenix plugin API.
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

function toFullwidth(text: string): string {
  return text.replace(/[ -~]/g, c =>
    c === " " ? "\u3000" : String.fromCharCode(c.charCodeAt(0) + 0xfee0)
  );
}

phoenix.messages.onSend(text => {
  if (!text) return;
  return toFullwidth(text);
});
