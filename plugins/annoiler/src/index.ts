/*
 * Adapted from MaltCord's src/testcordplugins/annoiler/index.ts for the Phoenix plugin API.
 * Copyright (c) 2024 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

phoenix.commands.register({
  name: "annoil",
  description: "Makes you send messages with spoilers around every single character.",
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
      .split("")
      .map(char => `||${char}||`)
      .join("");
  },
});
