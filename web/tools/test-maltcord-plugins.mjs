// Runs the bundled MaltCord plugins (bookmarks, message-reminders, word-count and the text
// commands) against a mocked `phoenix` object that follows crates/runtime/phoenix.d.ts.
// usage: node web/tools/test-maltcord-plugins.mjs [bundles dir, default web/plugins]
// bundle first: node web/tools/bundle-plugins.ts --out <dir> bookmarks message-reminders word-count bold-text clap-text small-caps vaporwave-text
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const DIR = (process.argv[2] ?? "web/plugins").replace(/[\\/]+$/, "");
const tick = () => new Promise(r => setImmediate(r));
const plain = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

function makeStorage(seed = {}) {
  const map = new Map(Object.entries(seed).map(([k, v]) => [k, JSON.stringify(v)]));
  return {
    map,
    get: k => (map.has(k) ? JSON.parse(map.get(k)) : undefined),
    set: (k, v) => map.set(k, JSON.stringify(v)),
  };
}

function load(name, opts = {}) {
  const store = makeStorage(opts.store);
  const actions = [];
  const accessories = [];
  const commands = new Map();
  const unloads = [];
  const toasts = [];
  const notes = [];
  const copies = [];
  const opened = [];
  const logs = [];
  const sleeps = [];
  const sleepResolvers = [];
  const chooses = [];
  let chooseAnswers = [...(opts.choose ?? [])];

  const phoenix = {
    storage: { get: store.get, set: store.set },
    here: () => opts.here ?? { channelId: null, guildId: null, userId: "me" },
    log: {
      debug() {},
      info() {},
      warn: (...a) => logs.push(["warn", ...a.join(" ")]),
      error: (...a) => logs.push(["error", ...a.join(" ")]),
    },
    sleep: ms => {
      sleeps.push(ms);
      return new Promise(res => sleepResolvers.push(res));
    },
    onUnload: fn => unloads.push(fn),
    ui: {
      addMessageAction: a => {
        actions.push(a);
        return () => {};
      },
      addMessageAccessory: a => {
        accessories.push(a);
        return () => {};
      },
      toast: t => toasts.push(t),
      notify: n => notes.push(n),
      copy: t => copies.push(t),
      choose: async o => {
        chooses.push(o);
        return chooseAnswers.length ? chooseAnswers.shift() : -1;
      },
      openUrl: opts.noOpenUrl ? undefined : u => opened.push(u),
    },
    commands: {
      register: c => {
        commands.set(c.name, c);
        return () => {};
      },
    },
  };

  const context = vm.createContext({ phoenix });
  if (opts.clock) {
    context.__clock = opts.clock;
    vm.runInContext(
      `(() => {
        const RealDate = Date;
        class FakeDate extends RealDate {
          constructor(...args) { if (args.length === 0) super(__clock.now); else super(...args); }
          static now() { return __clock.now; }
        }
        globalThis.Date = FakeDate;
      })();`,
      context
    );
  }
  const code = readFileSync(`${DIR}/${name}.js`, "utf8");
  vm.runInContext(code, context, { filename: `${name}.js` });

  return {
    store,
    actions,
    accessories,
    commands,
    unloads,
    toasts,
    notes,
    copies,
    opened,
    logs,
    sleeps,
    chooses,
    setAnswers: a => {
      chooseAnswers = [...a];
    },
    resolveSleep: () => {
      const res = sleepResolvers.shift();
      if (res) res();
      return !!res;
    },
    banner: code.split("\n").filter(l => l.startsWith("// @")),
  };
}

function message(over = {}) {
  return {
    id: "m1",
    channel_id: "c1",
    guild_id: "g1",
    content: "hello bookmark",
    author: { username: "alice" },
    ...over,
  };
}

// ---------- word-count ----------
{
  const p = load("word-count");
  assert.equal(p.accessories.length, 1);
  const acc = p.accessories[0];
  assert.equal(acc.placement, "content");
  assert.equal(acc.priority, 2);
  assert.equal(acc.render({ message: { content: "one two three four five" } }), null);
  assert.equal(acc.render({ message: { content: "one two three four five six" } }), "6 words, 27 characters");
  assert.equal(acc.render({ message: { content: "a\u00a0b c d e f" } }), "6 words, 11 characters");
  assert.equal(acc.render({ message: { content: "   " } }), null);
  assert.equal(acc.render({ message: {} }), null);
  assert.equal(acc.render({}), null);
  console.log("ok word-count");
}

// ---------- bold-text ----------
{
  const p = load("bold-text");
  const cmd = p.commands.get("bold");
  assert.ok(cmd);
  assert.equal(cmd.options[0].name, "message");
  assert.equal(cmd.options[0].type, "text");
  assert.equal(cmd.options[0].required, true);
  const out = cmd.execute("", { options: { message: "Az 09!" } });
  assert.equal(out, String.fromCodePoint(0x1d400, 0x1d433, 32, 0x1d7ce, 0x1d7d7, 33));
  assert.equal(cmd.execute("hi", { options: {} }), String.fromCodePoint(0x1d421, 0x1d422));
  assert.equal(cmd.execute(undefined, { options: { message: "" } }), "");
  console.log("ok bold-text");
}

// ---------- clap-text ----------
{
  const p = load("clap-text");
  const cmd = p.commands.get("clap");
  assert.ok(cmd);
  assert.equal(cmd.execute("", { options: { message: "  hello   world " } }), "hello \u{1F44F} world");
  assert.equal(cmd.execute("a b", { options: {} }), "a \u{1F44F} b");
  assert.equal(cmd.execute(undefined, { options: { message: "   " } }), "");
  console.log("ok clap-text");
}

// ---------- small-caps ----------
{
  const p = load("small-caps");
  const cmd = p.commands.get("smallcaps");
  assert.ok(cmd);
  const expected = "\u029c\u1d07\u029f\u029f\u1d0f qx\u1d22!";
  assert.equal(cmd.execute("", { options: { message: "Hello Qxz!" } }), expected);
  assert.equal(cmd.execute("AB", { options: {} }), "\u1d00\u0299");
  console.log("ok small-caps");
}

// ---------- vaporwave-text ----------
{
  const p = load("vaporwave-text");
  const cmd = p.commands.get("vaporwave");
  assert.ok(cmd);
  assert.equal(cmd.execute("", { options: { message: "Hi!" } }), "\uff28\uff49\uff01");
  assert.equal(cmd.execute("a b", { options: {} }), "\uff41\u3000\uff42");
  assert.equal(cmd.execute(undefined, { options: { message: "" } }), "");
  console.log("ok vaporwave-text");
}

// ---------- bookmarks ----------
{
  const p = load("bookmarks");
  assert.deepEqual(p.banner, [
    "// @description Privately bookmark messages and jump back to them from /bookmarks",
    "// @version 1.0.0",
    "// @author sirphantom89 (MaltCord)",
    "// @permissions links",
  ]);
  assert.equal(p.actions.length, 2);
  assert.equal(p.commands.size, 1);
  const add = p.actions.find(a => a.label === "Bookmark message");
  const remove = p.actions.find(a => a.label === "Remove bookmark");
  assert.ok(add && remove);

  const ctx1 = { messageId: "m1", message: message() };
  assert.equal(add.visible(ctx1), true);
  assert.equal(remove.visible(ctx1), false);

  add.onPress(ctx1);
  let saved = plain(p.store.get("bookmarks"));
  assert.equal(saved.length, 1);
  assert.equal(saved[0].messageId, "m1");
  assert.equal(saved[0].channelId, "c1");
  assert.equal(saved[0].guildId, "g1");
  assert.equal(saved[0].author, "alice");
  assert.equal(saved[0].content, "hello bookmark");
  assert.equal(typeof saved[0].time, "number");
  assert.match(p.toasts.at(-1), /bookmarked/i);
  assert.equal(add.visible(ctx1), false);
  assert.equal(remove.visible(ctx1), true);

  // pressing add again does not duplicate
  add.onPress(ctx1);
  assert.equal(plain(p.store.get("bookmarks")).length, 1);

  // guild id comes from here() when message lacks guild_id
  const ctx2 = {
    messageId: "m2",
    message: message({ id: "m2", channel_id: "c2", guild_id: undefined, content: "second", author: { username: "bob" } }),
  };
  // here() is fixed per load; reload with here matching c2 to test fallback
  const p2 = load("bookmarks", {
    store: { bookmarks: p.store.get("bookmarks") },
    here: { channelId: "c2", guildId: "g9", userId: "me" },
  });
  p2.actions.find(a => a.label === "Bookmark message").onPress(ctx2);
  saved = plain(p2.store.get("bookmarks"));
  assert.equal(saved.length, 2);
  assert.equal(saved[0].messageId, "m2");
  assert.equal(saved[0].guildId, "g9");

  // /bookmarks jump (list is newest first: m2, m1) -> pick index 1 = m1
  p2.setAnswers([1, 0]);
  await p2.commands.get("bookmarks").execute("");
  assert.equal(p2.chooses.length, 2);
  assert.equal(p2.chooses[0].title, "Bookmarks (2)");
  assert.equal(plain(p2.chooses[0].options)[0].label, "bob: second");
  assert.equal(plain(p2.chooses[0].options)[1].label, "alice: hello bookmark");
  assert.equal(plain(p2.chooses[1].options).join("|"), "Jump|Remove");
  assert.equal(p2.opened.length, 1);
  assert.equal(p2.opened[0], "discord://-/channels/g1/c1/m1");

  // remove through command: pick m2 (index 0), then Remove (1)
  p2.setAnswers([0, 1]);
  await p2.commands.get("bookmarks").execute("");
  saved = plain(p2.store.get("bookmarks"));
  assert.equal(saved.length, 1);
  assert.equal(saved[0].messageId, "m1");
  assert.equal(p2.toasts.at(-1), "Bookmark removed");

  // cancelled chooser does nothing
  p2.setAnswers([-1]);
  await p2.commands.get("bookmarks").execute("");
  assert.equal(plain(p2.store.get("bookmarks")).length, 1);

  // mobile fallback: no openUrl -> copy https link
  const p3 = load("bookmarks", {
    store: { bookmarks: p2.store.get("bookmarks") },
    noOpenUrl: true,
    choose: [0, 0],
  });
  await p3.commands.get("bookmarks").execute("");
  assert.equal(p3.opened.length, 0);
  assert.equal(p3.copies[0], "https://discord.com/channels/g1/c1/m1");
  assert.equal(p3.toasts.at(-1), "Bookmark link copied");

  // remove action
  p3.actions.find(a => a.label === "Remove bookmark").onPress({ messageId: "m1", message: message() });
  assert.equal(plain(p3.store.get("bookmarks")).length, 0);
  assert.equal(p3.toasts.at(-1), "Bookmark removed");

  // empty state
  p3.setAnswers([]);
  await p3.commands.get("bookmarks").execute("");
  assert.equal(p3.chooses.length, 2); // no new chooser
  assert.match(p3.toasts.at(-1), /No bookmarks yet/);

  // no message loaded
  const p4 = load("bookmarks");
  p4.actions.find(a => a.label === "Bookmark message").onPress({ messageId: "m9" });
  assert.equal(plain(p4.store.get("bookmarks")), undefined);
  assert.equal(p4.toasts.at(-1), "This message is not loaded yet.");
  console.log("ok bookmarks");
}

// ---------- message-reminders ----------
{
  const T0 = new Date(2026, 11, 30, 12, 0, 0, 0).getTime();
  const clock = { now: T0 };
  const p = load("message-reminders", { clock });
  await tick();
  await tick();
  assert.equal(p.actions.length, 1);
  const action = p.actions[0];
  assert.equal(action.label, "Remind me");
  assert.deepEqual(plain(action.children).map(c => c.label), [
    "In 30 minutes",
    "In 1 hour",
    "In 3 hours",
    "This evening",
    "Tomorrow morning",
  ]);
  assert.equal(p.sleeps[0], 30_000);
  assert.equal(p.sleeps.length, 1);

  const ctx = {
    messageId: "m1",
    message: message({ author: { username: "alice" }, content: "buy milk" }),
  };
  assert.equal(action.visible(ctx), true);
  assert.equal(action.visible({ messageId: "m1" }), false);

  action.children[0].onPress(ctx);
  let saved = plain(p.store.get("reminders"));
  assert.equal(saved.length, 1);
  assert.equal(saved[0].remindAt, T0 + 30 * 60_000);
  assert.equal(saved[0].id, `m1-${T0 + 30 * 60_000}`);
  assert.equal(saved[0].guildId, "g1");
  assert.equal(saved[0].author, "alice");
  assert.equal(saved[0].content, "buy milk");
  assert.match(p.toasts.at(-1), /^Reminder set for /);

  // pressing phone fallback parent opens chooser; answer 1 = In 1 hour
  p.setAnswers([1]);
  await action.onPress(ctx);
  assert.equal(p.chooses[0].title, "Remind me");
  assert.equal(plain(p.chooses[0].options).length, 5);
  saved = plain(p.store.get("reminders"));
  assert.equal(saved.length, 2);
  assert.ok(saved.some(r => r.remindAt === T0 + 60 * 60_000));
  saved.sort((a, b) => a.remindAt - b.remindAt);
  assert.equal(saved[0].remindAt, T0 + 30 * 60_000);

  // evening and morning presets relative to noon
  action.children[3].onPress(ctx);
  action.children[4].onPress(ctx);
  saved = plain(p.store.get("reminders"));
  const evening = new Date(2026, 11, 30, 18, 0, 0, 0).getTime();
  const morning = new Date(2026, 11, 31, 9, 0, 0, 0).getTime();
  assert.ok(saved.some(r => r.remindAt === evening));
  assert.ok(saved.some(r => r.remindAt === morning));

  // evening after 18:00 rolls to tomorrow
  clock.now = new Date(2026, 11, 30, 20, 0, 0, 0).getTime();
  action.children[3].onPress({ messageId: "m2", message: message({ id: "m2", channel_id: "c2", guild_id: undefined, content: "late" }) });
  saved = plain(p.store.get("reminders"));
  const lateEvening = saved.find(r => r.messageId === "m2");
  assert.equal(lateEvening.remindAt, new Date(2026, 11, 31, 18, 0, 0, 0).getTime());
  assert.equal(lateEvening.guildId, null);

  // due reminder fires on the next tick and is removed
  const beforeNotes = p.notes.length;
  clock.now = T0 + 30 * 60_000;
  assert.equal(p.resolveSleep(), true);
  await tick();
  await tick();
  assert.equal(p.notes.length, beforeNotes + 1);
  const note = p.notes.at(-1);
  assert.equal(note.title, "Reminder: message from alice");
  assert.equal(note.body, "buy milk");
  assert.equal(note.durationMs, 0);
  note.onPress();
  assert.equal(p.opened.at(-1), "discord://-/channels/g1/c1/m1");
  saved = plain(p.store.get("reminders"));
  assert.ok(!saved.some(r => r.id === `m1-${T0 + 30 * 60_000}`));
  assert.equal(p.sleeps.length, 2);

  // /reminders: jump to sorted first (evening today), then cancel another
  p.setAnswers([0, 0]);
  await p.commands.get("reminders").execute("");
  assert.match(p.chooses.at(-2).title, /^Reminders \(\d+\)$/);
  assert.equal(p.opened.at(-1), "discord://-/channels/g1/c1/m1");
  const countBefore = plain(p.store.get("reminders")).length;
  p.setAnswers([0, 1]);
  await p.commands.get("reminders").execute("");
  assert.equal(plain(p.store.get("reminders")).length, countBefore - 1);
  assert.equal(p.toasts.at(-1), "Reminder cancelled");

  // unload stops the timer loop
  const sleepCount = p.sleeps.length;
  for (const fn of p.unloads) fn();
  p.resolveSleep();
  await tick();
  await tick();
  assert.equal(p.sleeps.length, sleepCount);
  console.log("ok message-reminders");

  // persisted due reminder fires on load and is cleared
  const due = { id: "m7-1", messageId: "m7", channelId: "c7", guildId: "g7", author: "carol", content: "", remindAt: 5 };
  const p2 = load("message-reminders", { clock: { now: T0 }, store: { reminders: [due] } });
  await tick();
  await tick();
  assert.equal(p2.notes.length, 1);
  assert.equal(p2.notes[0].title, "Reminder: message from carol");
  assert.equal(p2.notes[0].body, "Jump to the message you saved.");
  assert.equal(plain(p2.store.get("reminders")).length, 0);
  p2.notes[0].onPress();
  assert.equal(p2.opened[0], "discord://-/channels/g7/c7/m7");

  // no timers when reminders list is empty / broken storage
  const p3 = load("message-reminders", { clock: { now: T0 }, store: { reminders: "garbage" } });
  await tick();
  await tick();
  assert.equal(p3.notes.length, 0);
  for (const fn of p3.unloads) fn();
  console.log("ok message-reminders persistence");
}

console.log("all MaltCord plugin tests passed");
