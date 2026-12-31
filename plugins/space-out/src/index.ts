/*
 * Adapted from MaltCord's src/testcordplugins/spaceOut/index.ts for the Phoenix plugin API.
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

phoenix.commands.register({
  name: "spaceout",
  description: "Space out every letter",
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
    return (text || "").split("").join(" ");
  },
});
