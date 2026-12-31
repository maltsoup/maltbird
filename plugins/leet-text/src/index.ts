/*
 * Adapted from MaltCord's src/testcordplugins/leetText/index.ts for the Phoenix plugin API.
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

const SWAPS: Record<string, string> = {
  a: "4",
  e: "3",
  i: "1",
  o: "0",
  s: "5",
  t: "7",
  b: "8",
  g: "9",
  l: "1",
};

phoenix.commands.register({
  name: "leet",
  description: "Convert to leetspeak",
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
    return (text || "").replace(/[aeiostbgl]/gi, c => SWAPS[c.toLowerCase()]);
  },
});
