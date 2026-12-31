/*
 * Adapted from MaltCord's src/testcordplugins/clapText/index.ts for the Phoenix plugin API.
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

const CLAP = "\u{1F44F}";

phoenix.commands.register({
  name: "clap",
  description: "Put claps between words",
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
    return (text || "")
      .split(/\s+/)
      .filter(Boolean)
      .join(` ${CLAP} `);
  },
});
