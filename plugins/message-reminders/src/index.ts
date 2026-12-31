/*
 * Adapted from MaltCord's src/testcordplugins/MessageReminders/index.tsx for the Phoenix plugin API.
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

interface Reminder {
  id: string;
  messageId: string;
  channelId: string;
  guildId: string | null;
  author: string;
  content: string;
  remindAt: number;
}

const KEY = "reminders";
const CHECK_MS = 30_000;
const MAX_REMINDERS = 500;
const MAX_SHOWN = 25;
const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

let stopped = false;

function loadReminders(): Reminder[] {
  const raw = phoenix.storage.get<Reminder[]>(KEY);
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    r =>
      r &&
      typeof r.id === "string" &&
      typeof r.messageId === "string" &&
      typeof r.channelId === "string" &&
      typeof r.remindAt === "number"
  );
}

function saveReminders(list: Reminder[]): void {
  list.sort((a, b) => a.remindAt - b.remindAt);
  phoenix.storage.set(KEY, list.slice(0, MAX_REMINDERS));
}

function pad(n: number): string {
  return n < 10 ? "0" + n : "" + n;
}

function formatWhen(ms: number): string {
  const d = new Date(ms);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function clip(text: string, max = 70): string {
  const flat = (text || "").replace(/\s+/g, " ").trim();
  return flat.length > max ? flat.slice(0, max - 1) + "..." : flat;
}

function atHour(hour: number, dayOffset = 0): number {
  const d = new Date();
  d.setHours(hour, 0, 0, 0);
  return d.getTime() + dayOffset * 86_400_000;
}

const PRESETS: { label: string; at: () => number }[] = [
  { label: "In 30 minutes", at: () => Date.now() + 30 * 60_000 },
  { label: "In 1 hour", at: () => Date.now() + 60 * 60_000 },
  { label: "In 3 hours", at: () => Date.now() + 3 * 60 * 60_000 },
  {
    label: "This evening",
    at: () => {
      const evening = atHour(18);
      return evening > Date.now() ? evening : atHour(18, 1);
    },
  },
  { label: "Tomorrow morning", at: () => atHour(9, 1) },
];

function guildIdFor(message: any, channelId: string): string | null {
  if (typeof message?.guild_id === "string" && message.guild_id) return message.guild_id;
  const here = phoenix.here?.();
  if (here && here.channelId === channelId && here.guildId) return here.guildId;
  return null;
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
      phoenix.log.warn(`message-reminders: could not open link: ${String(err)}`);
    }
  }
  phoenix.ui.copy(linkFor(guildId, channelId, messageId, false));
  phoenix.ui.toast("Reminder link copied");
}

function setReminder(ctx: any, presetIndex: number): void {
  const preset = PRESETS[presetIndex];
  if (!preset) return;
  const message = ctx.message;
  if (!message) {
    phoenix.ui.toast("This message is not loaded yet.");
    return;
  }
  const remindAt = preset.at();
  const author =
    (message.author && (message.author.global_name || message.author.username)) || "Unknown";
  const reminder: Reminder = {
    id: `${message.id}-${remindAt}`,
    messageId: message.id,
    channelId: message.channel_id,
    guildId: guildIdFor(message, message.channel_id),
    author,
    content: (message.content || "").slice(0, 140),
    remindAt,
  };
  const list = loadReminders().filter(r => r.id !== reminder.id);
  saveReminders([...list, reminder]);
  phoenix.ui.toast(`Reminder set for ${formatWhen(remindAt)}.`);
}

function fire(r: Reminder): void {
  phoenix.ui.notify({
    title: `Reminder: message from ${r.author}`,
    body: r.content || "Jump to the message you saved.",
    durationMs: 0,
    onPress: () => jumpTo(r.guildId, r.channelId, r.messageId),
  });
}

async function checkDue(): Promise<void> {
  const now = Date.now();
  const list = loadReminders();
  const due = list.filter(r => r.remindAt <= now);
  if (!due.length) return;
  saveReminders(list.filter(r => r.remindAt > now));
  for (const r of due) fire(r);
}

async function watch(): Promise<void> {
  while (!stopped) {
    await checkDue();
    try {
      await phoenix.sleep(CHECK_MS);
    } catch (err) {
      phoenix.log.warn(`message-reminders: timer stopped: ${String(err)}`);
      return;
    }
  }
}

phoenix.ui.addMessageAction({
  label: "Remind me",
  priority: 15,
  visible: ctx => !!ctx.message,
  children: PRESETS.map((p, i) => ({
    label: p.label,
    onPress: ctx => setReminder(ctx, i),
  })),
  async onPress(ctx) {
    const pick = await phoenix.ui.choose({
      title: "Remind me",
      options: PRESETS.map(p => p.label),
    });
    if (pick >= 0) setReminder(ctx, pick);
  },
});

phoenix.commands.register({
  name: "reminders",
  description: "Open your message reminders",
  async execute() {
    const list = loadReminders().slice().sort((a, b) => a.remindAt - b.remindAt);
    if (!list.length) {
      phoenix.ui.toast("No reminders yet. Use the message menu to set one.");
      return;
    }
    const shown = list.slice(0, MAX_SHOWN);
    const pick = await phoenix.ui.choose({
      title: `Reminders (${list.length})`,
      options: shown.map(r => ({
        label: `${formatWhen(r.remindAt)} - ${r.author}: ${clip(r.content) || "(no text)"}`,
      })),
    });
    if (pick < 0 || pick >= shown.length) return;
    const r = shown[pick];
    const action = await phoenix.ui.choose({
      message: `${formatWhen(r.remindAt)} - ${r.author}: ${clip(r.content, 140) || "(no text)"}`,
      options: ["Jump", "Cancel reminder"],
    });
    if (action === 0) {
      jumpTo(r.guildId, r.channelId, r.messageId);
    } else if (action === 1) {
      saveReminders(loadReminders().filter(x => x.id !== r.id));
      phoenix.ui.toast("Reminder cancelled");
    }
  },
});

phoenix.onUnload(() => {
  stopped = true;
});

watch().catch(err => phoenix.log.error(`message-reminders: ${String(err)}`));
