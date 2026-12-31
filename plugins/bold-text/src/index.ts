/*
 * Adapted from MaltCord's src/testcordplugins/boldText/index.ts for the Phoenix plugin API.
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

function toBold(text: string): string {
  return [...text]
    .map(ch => {
      const c = ch.codePointAt(0) as number;
      if (c >= 65 && c <= 90) return String.fromCodePoint(0x1d400 + c - 65);
      if (c >= 97 && c <= 122) return String.fromCodePoint(0x1d41a + c - 97);
      if (c >= 48 && c <= 57) return String.fromCodePoint(0x1d7ce + c - 48);
      return ch;
    })
    .join("");
}

phoenix.commands.register({
  name: "bold",
  description: "Make your text unicode-bold",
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
    return toBold(text || "");
  },
});
