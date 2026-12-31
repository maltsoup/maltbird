/*
 * Adapted from MaltCord's src/testcordplugins/embedBuilder/index.tsx for the Phoenix plugin API.
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

const settings = phoenix.settings.define({
  defaultColor: {
    title: "Default color",
    description: "Default embed color in hex, for example #5865F2",
    type: "color",
    default: "#5865F2",
  },
  autoCopy: {
    title: "Auto copy",
    description: "Automatically copy the generated JSON to the clipboard",
    type: "switch",
    default: true,
  },
});

function hexToDecimal(hex: string): number {
  return parseInt(hex.replace("#", ""), 16);
}

function reply(ctx: { reply(text: string): void }, json: string): void {
  if (settings.autoCopy) phoenix.ui.copy(json);

  const note = settings.autoCopy
    ? "\u2705 Copied to clipboard! Paste into https://discohook.org/"
    : "Copy this JSON and paste into https://discohook.org/";

  ctx.reply("```json\n" + json + "\n```\n" + note);
}

function option(ctx: any, name: string, fallback: string): string {
  const value = ctx.options?.[name];
  return typeof value === "string" ? value : fallback;
}

phoenix.commands.register({
  name: "embedbuild",
  description: "Generate embed JSON",
  options: [
    { name: "title", description: "Embed title", type: "text", required: true },
    { name: "description", description: "Embed description", type: "text", required: true },
    {
      name: "color",
      description: "Embed color (hex format, e.g. #FF0000)",
      type: "text",
      required: false,
    },
    { name: "image", description: "Image URL", type: "text", required: false },
    { name: "thumbnail", description: "Thumbnail URL", type: "text", required: false },
    { name: "footer", description: "Footer text", type: "text", required: false },
  ],
  execute(args, ctx) {
    const image = option(ctx, "image", "");
    const thumbnail = option(ctx, "thumbnail", "");
    const footer = option(ctx, "footer", "");

    const embed: Record<string, unknown> = {
      title: option(ctx, "title", ""),
      description: option(ctx, "description", ""),
      color: hexToDecimal(option(ctx, "color", settings.defaultColor)),
      timestamp: new Date().toISOString(),
    };

    if (image) embed.image = { url: image };
    if (thumbnail) embed.thumbnail = { url: thumbnail };
    if (footer) embed.footer = { text: footer };

    reply(ctx, JSON.stringify({ embeds: [embed] }, null, 2));
  },
});

phoenix.commands.register({
  name: "embedfield",
  description: "Generate embed JSON with fields",
  options: [
    { name: "title", description: "Embed title", type: "text", required: true },
    {
      name: "fields",
      description: "Fields (format: Name1:Value1|Name2:Value2)",
      type: "text",
      required: true,
    },
    {
      name: "color",
      description: "Embed color (hex format)",
      type: "text",
      required: false,
    },
  ],
  execute(args, ctx) {
    const fields = option(ctx, "fields", "")
      .split("|")
      .map(field => {
        const [name, value] = field.split(":");
        return { name: name?.trim() || "Field", value: value?.trim() || "Value", inline: false };
      });

    const embed = {
      title: option(ctx, "title", ""),
      fields,
      color: hexToDecimal(option(ctx, "color", settings.defaultColor)),
      timestamp: new Date().toISOString(),
    };

    reply(ctx, JSON.stringify({ embeds: [embed] }, null, 2));
  },
});
