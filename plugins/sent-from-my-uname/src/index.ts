/*
 * Adapted from MaltCord's src/testcordplugins/sentfrommyuname/index.ts for the Phoenix plugin API.
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

const ESCAPE_PREFIX = "nouname";

const settings = phoenix.settings.define({
  channelWhitelist: {
    title: "Channel whitelist",
    description: "Only sign messages in these channels (comma separated, empty for all)",
    type: "text",
    default: "",
  },
});

function listed(value: string): string[] {
  return value
    .split(",")
    .map(entry => entry.trim())
    .filter(Boolean);
}

const offRequest = phoenix.discord.onRequest({ method: "POST", pathPrefix: "/channels/" }, req => {
  const path = req.path.split("?")[0];
  const match = /^\/channels\/([^/]+)\/messages\/?$/.exec(path);
  if (!match) return;

  const channelId = match[1];
  if (settings.channelWhitelist && !listed(settings.channelWhitelist).includes(channelId)) return;

  const body = req.json<Record<string, unknown>>();
  if (!body || typeof body.content !== "string") return;

  let content = body.content;
  if (content.startsWith(`${ESCAPE_PREFIX} `)) {
    content = content.slice(ESCAPE_PREFIX.length + 1);
  } else {
    content += `\n\nSent from my ${phoenix.platform}`;
  }

  if (content === body.content) return;
  return { body: { ...body, content } };
});

phoenix.onUnload(() => {
  offRequest();
});
