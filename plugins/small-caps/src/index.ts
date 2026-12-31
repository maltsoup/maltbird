/*
 * Adapted from MaltCord's src/testcordplugins/smallCaps/index.ts for the Phoenix plugin API.
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

const CAPS: Record<string, string> = {
  a: "\u1d00",
  b: "\u0299",
  c: "\u1d04",
  d: "\u1d05",
  e: "\u1d07",
  f: "\ua730",
  g: "\u0262",
  h: "\u029c",
  i: "\u026a",
  j: "\u1d0a",
  k: "\u1d0b",
  l: "\u029f",
  m: "\u1d0d",
  n: "\u0274",
  o: "\u1d0f",
  p: "\u1d18",
  q: "q",
  r: "\u0280",
  s: "\ua731",
  t: "\u1d1b",
  u: "\u1d1c",
  v: "\u1d20",
  w: "\u1d21",
  x: "x",
  y: "\u028f",
  z: "\u1d22",
};

phoenix.commands.register({
  name: "smallcaps",
  description: "Convert to small caps",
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
    return (text || "").toLowerCase().replace(/[a-z]/g, c => CAPS[c] ?? c);
  },
});
