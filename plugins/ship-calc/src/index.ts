/*
 * Adapted from MaltCord's src/testcordplugins/shipCalc/index.ts for the Phoenix plugin API.
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Stable per name-pair so the same couple always gets the same score.
function score(a: string, b: string): number {
  const s = [a.trim().toLowerCase(), b.trim().toLowerCase()].sort().join("💕");
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h % 101;
}

phoenix.commands.register({
  name: "ship",
  description: "Calculate a love percentage between two people",
  options: [
    { name: "a", description: "Person one", type: "text", required: true },
    { name: "b", description: "Person two", type: "text", required: true },
  ],
  execute(args, ctx) {
    const aValue = ctx.options?.a;
    const bValue = ctx.options?.b;
    const a = typeof aValue === "string" ? aValue : "";
    const b = typeof bValue === "string" ? bValue : "";
    const pct = score(a, b);
    const heart = pct > 80 ? "💞" : pct > 50 ? "💖" : pct > 25 ? "💗" : "💔";
    return `${heart} **${a}** + **${b}** = **${pct}%**`;
  },
});
