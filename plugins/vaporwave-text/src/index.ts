/*
 * Adapted from MaltCord's src/testcordplugins/vaporwaveText/index.ts for the Phoenix plugin API.
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

function toFullwidth(text: string): string {
  return text.replace(/[ -~]/g, c =>
    c === " " ? "\u3000" : String.fromCharCode(c.charCodeAt(0) + 0xfee0)
  );
}

phoenix.commands.register({
  name: "vaporwave",
  description: "Convert text to fullwidth characters",
  options: [
    {
      name: "message",
      description: "The message content",
      type: "text",
      required: true,
    },
  ],
  execute(args, ctx) {
    const value = ctx.options?.message;
    const text = typeof value === "string" ? value : args;
    return toFullwidth(text || "");
  },
});
