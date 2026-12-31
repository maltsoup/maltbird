/*
 * Adapted from MaltCord's src/testcordplugins/pollMaker/index.ts for the Phoenix plugin API.
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

const NUMBERS = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣", "6️⃣", "7️⃣", "8️⃣", "9️⃣", "🔟"];

phoenix.commands.register({
  name: "poll",
  description: "Make a poll: question | option one | option two",
  options: [
    {
      name: "text",
      description: "question | option | option ...",
      type: "text",
      required: true,
    },
  ],
  execute(args, ctx) {
    const value = ctx.options?.text;
    const input = typeof value === "string" ? value : args;
    const parts = (input || "").split("|").map(s => s.trim()).filter(Boolean);
    const question = parts.shift();
    const choices = parts.slice(0, NUMBERS.length);

    if (!question || choices.length < 2) {
      ctx.reply("Need a question and at least two options, split with `|`.");
      return;
    }

    const body = choices.map((choice, i) => `${NUMBERS[i]} ${choice}`).join("\n");
    return `📊 **${question}**\n${body}`;
  },
});
