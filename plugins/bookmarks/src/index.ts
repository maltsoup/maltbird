/*
 * Adapted from MaltCord's src/testcordplugins/Bookmarks/index.tsx for the Phoenix plugin API.
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

interface Bookmark {
  messageId: string;
  channelId: string;
  guildId: string | null;
  author: string;
  content: string;
  time: number;
}

const KEY = "bookmarks";
const MAX_BOOKMARKS = 500;
const MAX_SHOWN = 25;

function loadBookmarks(): Bookmark[] {
  const raw = phoenix.storage.get<Bookmark[]>(KEY);
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    b => b && typeof b.messageId === "string" && typeof b.channelId === "string"
  );
}

function saveBookmarks(list: Bookmark[]): void {
  phoenix.storage.set(KEY, list.slice(0, MAX_BOOKMARKS));
}

function isBookmarked(messageId: string): boolean {
  return loadBookmarks().some(b => b.messageId === messageId);
}

function clip(text: string, max = 70): string {
  const flat = (text || "").replace(/\s+/g, " ").trim();
  return flat.length > max ? flat.slice(0, max - 1) + "..." : flat;
}

function linkFor(
  guildId: string | null,
  channelId: string,
  messageId: string,
  inApp: boolean
): string {
  const guild = guildId || "@me";
  return inApp
    ? `discord://-/channels/${guild}/${channelId}/${messageId}`
    : `https://discord.com/channels/${guild}/${channelId}/${messageId}`;
}

function jumpTo(guildId: string | null, channelId: string, messageId: string): void {
  if (phoenix.ui.openUrl) {
    try {
      phoenix.ui.openUrl(linkFor(guildId, channelId, messageId, true));
      return;
    } catch (err) {
      phoenix.log.warn(`bookmarks: could not open link: ${String(err)}`);
    }
  }
  phoenix.ui.copy(linkFor(guildId, channelId, messageId, false));
  phoenix.ui.toast("Bookmark link copied");
}

function guildIdFor(message: any, channelId: string): string | null {
  if (typeof message?.guild_id === "string" && message.guild_id) return message.guild_id;
  const here = phoenix.here?.();
  if (here && here.channelId === channelId && here.guildId) return here.guildId;
  return null;
}

function addBookmark(ctx: any): void {
  const message = ctx.message;
  if (!message) {
    phoenix.ui.toast("This message is not loaded yet.");
    return;
  }
  const list = loadBookmarks().filter(b => b.messageId !== message.id);
  const author =
    (message.author && (message.author.global_name || message.author.username)) || "Unknown";
  const bookmark: Bookmark = {
    messageId: message.id,
    channelId: message.channel_id,
    guildId: guildIdFor(message, message.channel_id),
    author,
    content: (message.content || "").slice(0, 140),
    time: Date.now(),
  };
  saveBookmarks([bookmark, ...list]);
  phoenix.ui.toast("Message bookmarked. Use /bookmarks to open it.");
}

function removeBookmark(messageId: string): void {
  const list = loadBookmarks();
  const next = list.filter(b => b.messageId !== messageId);
  if (next.length === list.length) return;
  saveBookmarks(next);
  phoenix.ui.toast("Bookmark removed");
}

phoenix.ui.addMessageAction({
  label: "Bookmark message",
  priority: 10,
  visible: ctx => !!ctx.message && !isBookmarked(ctx.messageId),
  onPress(ctx) {
    addBookmark(ctx);
  },
});

phoenix.ui.addMessageAction({
  label: "Remove bookmark",
  priority: 10,
  visible: ctx => isBookmarked(ctx.messageId),
  onPress(ctx) {
    removeBookmark(ctx.messageId);
  },
});

phoenix.commands.register({
  name: "bookmarks",
  description: "Open your bookmarked messages",
  async execute() {
    const list = loadBookmarks();
    if (!list.length) {
      phoenix.ui.toast("No bookmarks yet. Use the message menu to bookmark one.");
      return;
    }
    const shown = list.slice(0, MAX_SHOWN);
    const pick = await phoenix.ui.choose({
      title: `Bookmarks (${list.length})`,
      options: shown.map(b => ({
        label: `${b.author}: ${clip(b.content) || "(no text)"}`,
      })),
    });
    if (pick < 0 || pick >= shown.length) return;
    const b = shown[pick];
    const action = await phoenix.ui.choose({
      message: `${b.author}: ${clip(b.content, 140) || "(no text)"}`,
      options: ["Jump", "Remove"],
    });
    if (action === 0) {
      jumpTo(b.guildId, b.channelId, b.messageId);
    } else if (action === 1) {
      removeBookmark(b.messageId);
    }
  },
});
