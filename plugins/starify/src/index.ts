/*
 * Adapted from MaltCord's src/testcordplugins/starify/index.ts for the Phoenix plugin API.
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

phoenix.commands.register({
  name: "starify",
  description: "Decorate your message with sparkles",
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
    return `✦ﾟ｡⋆ ${text || ""} ⋆｡ﾟ✦`;
  },
});
