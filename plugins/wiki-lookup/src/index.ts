/*
 * Adapted from MaltCord's src/testcordplugins/wikiLookup/index.ts for the Phoenix plugin API.
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

interface WikiSummary {
  type?: string;
  title?: string;
  extract?: string;
  content_urls?: {
    desktop?: {
      page?: string;
    };
  };
}

phoenix.commands.register({
  name: "wiki",
  description: "Look up a Wikipedia summary",
  options: [
    {
      name: "message",
      description: "The article to look up",
      type: "text",
      required: true,
    },
  ],
  async execute(args, ctx) {
    const value = ctx.options?.message;
    const raw = typeof value === "string" ? value : args;
    const query = (raw || "").trim();
    if (!query) return;

    try {
      const res = await phoenix.fetch(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(query)}`,
        { headers: { "User-Agent": "Maltbird (Discord Phoenix plugin)" } }
      );
      if (!res.ok) {
        ctx.reply(`No Wikipedia article found for **${query}**.`);
        return;
      }
      const data = res.json<WikiSummary>();
      if (data.type === "disambiguation" || !data.extract) {
        ctx.reply(`**${query}** is ambiguous \u2014 try being more specific.`);
        return;
      }
      const url =
        data.content_urls?.desktop?.page ??
        `https://en.wikipedia.org/wiki/${encodeURIComponent(query)}`;
      ctx.reply(`📚 **${data.title}**\n${data.extract}\n<${url}>`);
    } catch {
      ctx.reply("Couldn't reach Wikipedia right now.");
    }
  },
});
