/*
 * Adapted from MaltCord's src/testcordplugins/Freaky/index.ts for the Phoenix plugin API.
 * Copyright (c) 2024 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

const CHAR_MAP: Record<string, string> = {
  q: "𝓺", w: "𝔀", e: "𝓮", r: "𝓻", t: "𝓽", y: "𝔂", u: "𝓾", i: "𝓲", o: "𝓸", p: "𝓹",
  a: "𝓪", s: "𝓼", d: "𝓭", f: "𝓯", g: "𝓰", h: "𝓱", j: "𝓳", k: "𝓴", l: "𝓵", z: "𝔃",
  x: "𝔁", c: "𝓬", v: "𝓿", b: "𝓫", n: "𝓷", m: "𝓶", Q: "𝓠", W: "𝓦", E: "𝓔", R: "𝓡",
  T: "𝓣", Y: "𝓨", U: "𝓤", I: "𝓘", O: "𝓞", P: "𝓟", A: "𝓐", S: "𝓢", D: "𝓓", F: "𝓕",
  G: "𝓖", H: "𝓗", J: "𝓙", K: "𝓚", L: "𝓛", Z: "𝓩", X: "𝓧", C: "𝓒", V: "𝓥", B: "𝓑",
  N: "𝓝", M: "𝓜",
};

function makeFreaky(text: string): string {
  let out = text.trim() || "freaky";
  out = out.split("").map(char => CHAR_MAP[char] || char).join("");
  out += Math.random() < 0.25 ? " 👅" : " ❤️";
  return out;
}

phoenix.commands.register({
  name: "freakytransform",
  description: "it's freaky.",
  options: [
    {
      name: "message",
      description: "yoooo freaky",
      type: "text",
      required: true,
    },
  ],
  execute(args, ctx) {
    const value = ctx.options?.message;
    const text = typeof value === "string" ? value : args;
    return makeFreaky(text || "");
  },
});
