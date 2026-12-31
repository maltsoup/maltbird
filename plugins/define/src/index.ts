/*
 * Adapted from MaltCord's src/testcordplugins/define/index.ts for the Phoenix plugin API.
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

interface DictEntry {
  meanings: {
    partOfSpeech: string;
    definitions: { definition: string; example?: string }[];
  }[];
  phonetic?: string;
}

phoenix.commands.register({
  name: "define",
  description: "Look up the definition of a word",
  options: [
    {
      name: "message",
      description: "The word to define",
      type: "text",
      required: true,
    },
  ],
  async execute(args, ctx) {
    const value = ctx.options?.message;
    const raw = typeof value === "string" ? value : args;
    const word = (raw || "").trim();
    if (!word) return;

    try {
      const res = await phoenix.fetch(
        `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`
      );
      if (!res.ok) {
        ctx.reply(`No definition found for **${word}**.`);
        return;
      }
      const data = res.json<DictEntry[]>();
      const entry = data[0];
      if (!entry) {
        ctx.reply(`No definition found for **${word}**.`);
        return;
      }
      const lines: string[] = [
        `📖 **${word}**${entry.phonetic ? ` ${entry.phonetic}` : ""}`,
      ];

      for (const meaning of entry.meanings.slice(0, 3)) {
        const def = meaning.definitions[0];
        if (!def) continue;
        lines.push(`> *${meaning.partOfSpeech}* \u2014 ${def.definition}`);
        if (def.example) lines.push(`> _e.g. ${def.example}_`);
      }

      ctx.reply(lines.join("\n"));
    } catch {
      ctx.reply("Couldn't reach the dictionary right now.");
    }
  },
});
