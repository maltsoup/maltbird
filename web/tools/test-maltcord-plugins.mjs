// Runs the bundled MaltCord plugins against a mocked `phoenix` object that follows
// crates/runtime/phoenix.d.ts: bookmarks, message-reminders, word-count, the text commands,
// wiki-lookup, define, and the outgoing message hooks.
// usage: node web/tools/test-maltcord-plugins.mjs [bundles dir, default web/plugins]
// bundle first: node web/tools/bundle-plugins.ts --out <dir> bookmarks message-reminders word-count bold-text clap-text small-caps vaporwave-text space-out starify leet-text annoiler vibe-check poll-maker ship-calc freaky wiki-lookup define auto-vaporwave embedded-urls grammar write-upper-case polish-wording grammar-fix chatgpt clan-switcher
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
  const replies = [];
  const fetches = [];
  const discordRequests = [];
  const sendHooks = [];
  const settingsSchemas = {};
  let settingsTarget = null;
  let chooseAnswers = [...(opts.choose ?? [])];

  function makeSettings(schema) {
    const values = {};
    for (const [key, spec] of Object.entries(schema)) {
      if (spec.type === "button" || spec.type === "notice") continue;
      values[key] = spec.default !== undefined ? spec.default : spec.type === "switch" ? false : spec.type === "multiselect" ? [] : "";
      if (opts.settings && Object.prototype.hasOwnProperty.call(opts.settings, key)) {
        values[key] = opts.settings[key];
      }
    }
    const target = {};
    for (const [key, spec] of Object.entries(schema)) {
      if (spec.type === "button" || spec.type === "notice") continue;
      settingsSchemas[key] = spec;
      Object.defineProperty(target, key, {
        enumerable: true,
        get: () => values[key],
        set: value => {
          values[key] = value;
        },
      });
    }
    settingsTarget = target;
    return target;
  }

  const phoenix = {
    storage: { get: store.get, set: store.set },
    here: () => opts.here ?? { channelId: null, guildId: null, userId: "me" },
    log: {
      debug() {},
      info() {},
      warn: (...a) => logs.push(["warn", a.join(" ")]),
      error: (...a) => logs.push(["error", a.join(" ")]),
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
    settings: {
      define: schema => makeSettings(schema),
      requestRestart() {},
      cancelRestart() {},
    },
    messages: {
      onSend: (handler, options) => {
        sendHooks.push({ handler, options });
        return () => {
          const index = sendHooks.findIndex(h => h.handler === handler);
          if (index >= 0) sendHooks.splice(index, 1);
        };
      },
    },
    fetch: async (url, init) => {
      fetches.push({ url, init });
      if (!opts.fetch) throw new Error(`unexpected fetch: ${url}`);
      return opts.fetch(url, init);
    },
    discord: {
      put: async (path, body, init) => {
        discordRequests.push({ method: "put", path, body, init });
        if (!opts.discordPut) return { ok: true, status: 200, json: () => ({}) };
        return opts.discordPut(path, body, init);
      },
    },
  };

  const context = vm.createContext({ phoenix });
  let randomFn = null;
  const setRandom = value => {
    randomFn = typeof value === "function" ? value : () => value;
    context.__random = randomFn;
    vm.runInContext("Math.random = __random;", context);
  };
  if (opts.random !== undefined) setRandom(opts.random);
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
    replies,
    fetches,
    discordRequests,
    sendHooks,
    settings: settingsTarget ?? {},
    settingsSchemas,
    setRandom,
    run: async (name, args = "", options = {}) => {
      const cmd = commands.get(name);
      if (!cmd) throw new Error(`no command ${name}`);
      const reply = text => replies.push(text);
      const result = await cmd.execute(args, {
        channelId: "c1",
        currentUserId: "me",
        reply,
        options,
      });
      return { result, replies: replies.slice(-3) };
    },
    send: text => {
      let current = text;
      let cancelled = false;
      for (const { handler } of sendHooks) {
        const out = handler(current, { channelId: "c1", currentUserId: "me", reply: t => replies.push(t) });
        if (out === false) {
          cancelled = true;
          break;
        }
        if (typeof out === "string") current = out;
      }
      return cancelled ? false : current;
    },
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

// ---------- space-out ----------
{
  const p = load("space-out");
  const out = await p.run("spaceout", "", { message: "ab c" });
  assert.equal(out.result, "a b   c");
  assert.equal((await p.run("spaceout", "hi", {})).result, "h i");
  assert.equal((await p.run("spaceout", "", { message: "" })).result, "");
  console.log("ok space-out");
}

// ---------- starify ----------
{
  const p = load("starify");
  assert.equal((await p.run("starify", "", { message: "Hi" })).result, "✦ﾟ｡⋆ Hi ⋆｡ﾟ✦");
  assert.equal((await p.run("starify", "x", {})).result, "✦ﾟ｡⋆ x ⋆｡ﾟ✦");
  assert.equal((await p.run("starify", "", { message: "" })).result, "✦ﾟ｡⋆  ⋆｡ﾟ✦");
  console.log("ok starify");
}

// ---------- leet-text ----------
{
  const p = load("leet-text");
  assert.equal((await p.run("leet", "", { message: "Hello World!" })).result, "H3110 W0r1d!");
  assert.equal((await p.run("leet", "Leet", {})).result, "1337");
  assert.equal((await p.run("leet", "", { message: "" })).result, "");
  console.log("ok leet-text");
}

// ---------- annoiler ----------
{
  const p = load("annoiler");
  assert.equal((await p.run("annoil", "", { message: "ab" })).result, "||a||||b||");
  assert.equal((await p.run("annoil", "x", {})).result, "||x||");
  assert.equal((await p.run("annoil", "", { message: "" })).result, "");
  console.log("ok annoiler");
}

// ---------- vibe-check ----------
{
  const p = load("vibe-check", { random: 0 });
  assert.equal((await p.run("vibe", "")).result, "✦ the vibes are immaculate ✦");
  p.setRandom(0.999);
  assert.equal((await p.run("vibe", "ignored")).result, "🍹 sipping something pink by the fountain 🍹");
  p.setRandom(0.55);
  assert.equal((await p.run("vibe", "")).result, "💾 saving your aesthetic... done 💾");
  console.log("ok vibe-check");
}

// ---------- poll-maker ----------
{
  const p = load("poll-maker");
  const ok = await p.run("poll", "", { text: "Question? | Yes | No | Maybe" });
  assert.equal(ok.result, "📊 **Question?**\n1️⃣ Yes\n2️⃣ No\n3️⃣ Maybe");
  assert.equal((await p.run("poll", "Q | A | B", {})).result, "📊 **Q**\n1️⃣ A\n2️⃣ B");
  const bad = await p.run("poll", "", { text: "Only a question" });
  assert.equal(bad.result, undefined);
  assert.equal(p.replies.at(-1), "Need a question and at least two options, split with `|`.");
  const one = await p.run("poll", "", { text: "Q | only one" });
  assert.equal(one.result, undefined);
  assert.equal(p.replies.at(-1), "Need a question and at least two options, split with `|`.");
  const many = await p.run("poll", "", { text: `Q | ${Array.from({ length: 12 }, (_, i) => `c${i}`).join(" | ")}` });
  assert.equal(many.result.split("\n").length, 11);
  assert.ok(many.result.endsWith("🔟 c9"));
  console.log("ok poll-maker");
}

// ---------- ship-calc ----------
{
  const p = load("ship-calc");
  assert.equal((await p.run("ship", "", { a: "Alice", b: "Bob" })).result, "💖 **Alice** + **Bob** = **59%**");
  assert.equal((await p.run("ship", "", { a: "  a ", b: "B" })).result, "💞 **  a ** + **B** = **84%**");
  assert.equal((await p.run("ship", "", { a: "Sharp", b: "Dann" })).result, "💔 **Sharp** + **Dann** = **7%**");
  assert.equal((await p.run("ship", "", {})).result, "💞 **** + **** = **87%**");
  console.log("ok ship-calc");
}

// ---------- freaky ----------
{
  const p = load("freaky", { random: 0.1 });
  assert.equal((await p.run("freakytransform", "", { message: "abc" })).result, "𝓪𝓫𝓬 👅");
  p.setRandom(0.25);
  assert.equal((await p.run("freakytransform", "", { message: "  " })).result, "𝓯𝓻𝓮𝓪𝓴𝔂 ❤️");
  assert.equal((await p.run("freakytransform", "Hi", {})).result, "𝓗𝓲 ❤️");
  console.log("ok freaky");
}

// ---------- wiki-lookup ----------
{
  const okFetch = (data, ok = true, status = 200) => async () => ({ ok, status, json: () => data });
  const p = load("wiki-lookup", {
    fetch: okFetch({
      type: "standard",
      title: "Phoenix",
      extract: "A mythical bird.",
      content_urls: { desktop: { page: "https://en.wikipedia.org/wiki/Phoenix" } },
    }),
  });
  assert.deepEqual(p.banner.slice(-1), ["// @permissions http"]);
  const out = await p.run("wiki", "", { message: "phoenix bird" });
  assert.equal(out.result, undefined);
  assert.equal(p.replies.at(-1), "📚 **Phoenix**\nA mythical bird.\n<https://en.wikipedia.org/wiki/Phoenix>");
  assert.equal(p.fetches[0].url, "https://en.wikipedia.org/api/rest_v1/page/summary/phoenix%20bird");

  const fallbackUrl = load("wiki-lookup", {
    fetch: okFetch({ type: "standard", title: "C++", extract: "A language." }),
  });
  await fallbackUrl.run("wiki", "", { message: "C++" });
  assert.equal(fallbackUrl.replies.at(-1), "📚 **C++**\nA language.\n<https://en.wikipedia.org/wiki/C%2B%2B>");

  const missing = load("wiki-lookup", { fetch: okFetch({}, false, 404) });
  await missing.run("wiki", "", { message: "nope" });
  assert.equal(missing.replies.at(-1), "No Wikipedia article found for **nope**.");

  const ambiguous = load("wiki-lookup", { fetch: okFetch({ type: "disambiguation", extract: "x" }) });
  await ambiguous.run("wiki", "", { message: "Mercury" });
  assert.equal(ambiguous.replies.at(-1), "**Mercury** is ambiguous \u2014 try being more specific.");

  const noExtract = load("wiki-lookup", { fetch: okFetch({ type: "standard", title: "Empty" }) });
  await noExtract.run("wiki", "", { message: "Empty" });
  assert.equal(noExtract.replies.at(-1), "**Empty** is ambiguous \u2014 try being more specific.");

  const failing = load("wiki-lookup", { fetch: async () => { throw new Error("offline"); } });
  await failing.run("wiki", "", { message: "Anything" });
  assert.equal(failing.replies.at(-1), "Couldn't reach Wikipedia right now.");

  const empty = load("wiki-lookup");
  await empty.run("wiki", "   ", {});
  assert.equal(empty.fetches.length, 0);
  assert.equal(empty.replies.length, 0);
  console.log("ok wiki-lookup");
}

// ---------- define ----------
{
  const entry = {
    phonetic: "/wɜːrd/",
    meanings: [
      { partOfSpeech: "noun", definitions: [{ definition: "A unit of language.", example: "Say a word." }] },
      { partOfSpeech: "verb", definitions: [{ definition: "To express." }] },
    ],
  };
  const p = load("define", { fetch: async () => ({ ok: true, status: 200, json: () => [entry] }) });
  assert.deepEqual(p.banner.slice(-1), ["// @permissions http"]);
  const out = await p.run("define", "", { message: "word" });
  assert.equal(out.result, undefined);
  assert.equal(
    p.replies.at(-1),
    "📖 **word** /wɜːrd/\n> *noun* \u2014 A unit of language.\n> _e.g. Say a word._\n> *verb* \u2014 To express."
  );
  assert.equal(p.fetches[0].url, "https://api.dictionaryapi.dev/api/v2/entries/en/word");

  const noPhonetic = load("define", {
    fetch: async () => ({ ok: true, status: 200, json: () => [{ meanings: [{ partOfSpeech: "noun", definitions: [] }] }] }),
  });
  await noPhonetic.run("define", "", { message: "empty" });
  assert.equal(noPhonetic.replies.at(-1), "📖 **empty**");

  const missing = load("define", { fetch: async () => ({ ok: false, status: 404, json: () => ({}) }) });
  await missing.run("define", "", { message: "zzzz" });
  assert.equal(missing.replies.at(-1), "No definition found for **zzzz**.");

  const failing = load("define", { fetch: async () => { throw new Error("offline"); } });
  await failing.run("define", "", { message: "word" });
  assert.equal(failing.replies.at(-1), "Couldn't reach the dictionary right now.");

  const empty = load("define");
  await empty.run("define", "  ", {});
  assert.equal(empty.fetches.length, 0);
  console.log("ok define");
}

// ---------- auto-vaporwave ----------
{
  const p = load("auto-vaporwave");
  assert.deepEqual(p.banner.slice(-1), ["// @permissions messages"]);
  assert.equal(p.sendHooks.length, 1);
  assert.equal(p.send("Hi!"), "Ｈｉ！");
  assert.equal(p.send("a b"), "ａ　ｂ");
  assert.equal(p.send("é"), "é");
  assert.equal(p.send(""), "");
  console.log("ok auto-vaporwave");
}

// ---------- embedded-urls ----------
{
  const p = load("embedded-urls");
  assert.deepEqual(p.banner.slice(-1), ["// @permissions messages"]);
  assert.equal(p.sendHooks.length, 1);
  assert.equal(p.settings.rewriteInMessages, false);
  assert.equal(p.settings.twitterProvider, "www.fxtwitter.com");
  assert.equal(p.settings.redditProvider, "vxreddit.com");
  assert.equal(p.send("https://x.com/a"), "https://www.fxtwitter.com/a");
  assert.equal(p.send("  https://x.com/a  "), "https://www.fxtwitter.com/a");
  assert.equal(p.send("https://twitter.com/a"), "https://twitter.com/a");
  assert.equal(p.send("https://www.twitter.com/a?x=1#h"), "https://www.fxtwitter.com/a?x=1");
  assert.equal(p.send("https://www.instagram.com/p/x/"), "https://www.kkinstagram.com/p/x/");
  assert.equal(p.send("https://instagram.com/p/x/"), "https://instagram.com/p/x/");
  assert.equal(p.send("https://www.tiktok.com/@u/video/1?x=1#frag"), "https://www.tnktok.com/@u/video/1?x=1");
  assert.equal(p.send("https://x.com:443/a"), "https://www.fxtwitter.com/a");
  assert.equal(p.send("https://x.com:8443/a"), "https://x.com:8443/a");
  assert.equal(p.send("https://user@x.com/a"), "https://user@x.com/a");
  assert.equal(p.send("http://x.com/a"), "http://x.com/a");
  assert.equal(p.send("see https://x.com/a"), "see https://x.com/a");
  assert.equal(p.send("https://x.com/a\nhttps://youtu.be/b"), "https://x.com/a\nhttps://youtu.be/b");
  assert.equal(p.send("https://www.reddit.com/r/x"), "https://www.reddit.com/r/x");
  assert.equal(p.send("https://bsky.app/profile/x"), "https://bsky.app/profile/x");
  p.settings.enableReddit = true;
  p.settings.enableBluesky = true;
  assert.equal(p.send("https://www.reddit.com/r/x"), "https://vxreddit.com/r/x");
  assert.equal(p.send("https://old.reddit.com/r/x"), "https://vxreddit.com/r/x");
  assert.equal(p.send("https://bsky.app/profile/x"), "https://bskye.app/profile/x");
  p.settings.enableTwitter = false;
  assert.equal(p.send("https://x.com/a"), "https://x.com/a");
  p.settings.enableTwitter = true;
  p.settings.twitterProvider = "https://bad";
  assert.equal(p.send("https://x.com/a"), "https://x.com/a");
  p.settings.twitterProvider = "bad_host";
  assert.equal(p.send("https://x.com/a"), "https://x.com/a");
  p.settings.twitterProvider = "www.fxtwitter.com";

  p.settings.rewriteInMessages = true;
  assert.equal(
    p.send("see https://x.com/a, and https://www.instagram.com/p/b/)."),
    "see https://www.fxtwitter.com/a, and https://www.kkinstagram.com/p/b/)."
  );
  assert.equal(p.send("http://x.com/a#h"), "https://www.fxtwitter.com/a#h");
  assert.equal(p.send("code `https://x.com/a` stays"), "code `https://x.com/a` stays");
  assert.equal(p.send("```\nhttps://x.com/a\n```"), "```\nhttps://x.com/a\n```");
  assert.equal(p.send("~~~md\nhttps://x.com/a\n~~~\nhttps://x.com/b"), "~~~md\nhttps://x.com/a\n~~~\nhttps://www.fxtwitter.com/b");
  assert.equal(p.send("<https://x.com/a>"), "<https://x.com/a>");
  console.log("ok embedded-urls");
}

// ---------- grammar ----------
{
  const p = load("grammar");
  assert.deepEqual(p.banner.slice(-1), ["// @permissions messages"]);
  assert.equal(p.sendHooks.length, 1);
  assert.equal(p.settings.blockedWords, "");
  assert.equal(p.send("hello there. im fine"), "Hello there. I'm fine");
  assert.equal(p.send("dont worry, youre fine"), "Don't worry, you're fine");
  assert.equal(p.send("IM sure"), "I'M sure");
  assert.equal(p.send("one. two. three"), "One. Two. Three");
  assert.equal(p.send("im dont"), "I'm don't");
  p.settings.blockedWords = "hello";
  assert.equal(p.send("hello world"), "hello world");
  assert.equal(p.send("hello. world"), "hello. World");
  assert.equal(p.send(""), "");
  console.log("ok grammar");
}

// ---------- write-upper-case ----------
{
  const p = load("write-upper-case");
  assert.deepEqual(p.banner.slice(-1), ["// @permissions messages"]);
  assert.equal(p.sendHooks.length, 1);
  assert.equal(p.settings.blockedWords, "http, https, ok");
  assert.equal(p.send("hello there. how are you? ok fine"), "Hello there. How are you? ok fine");
  assert.equal(p.send("oklahoma is blocked by the prefix rule"), "oklahoma is blocked by the prefix rule");
  assert.equal(p.send("https://example.com is left alone. next one"), "https://example.com is left alone. Next one");
  assert.equal(p.send('"quoted." next'), '"quoted." Next');
  p.settings.blockedWords = "http, https, ok, no";
  assert.equal(p.send("no way! yes"), "no way! Yes");
  assert.equal(p.send(""), "");
  console.log("ok write-upper-case");
}

// ---------- polish-wording ----------
{
  const p = load("polish-wording");
  assert.deepEqual(p.banner.slice(-1), ["// @permissions messages"]);
  assert.equal(p.sendHooks.length, 1);
  assert.equal(p.settings.fixApostrophes, true);
  assert.equal(p.settings.fixCapitalization, false);
  assert.equal(p.send("dont worry"), "don't worry");
  assert.equal(p.send("Im sure"), "I'm sure");
  assert.equal(p.send("youre right"), "you're right");
  assert.equal(p.send("yall come here"), "y'all come here");
  assert.equal(p.send("dont `dont` dont"), "don't `dont` don't");
  assert.equal(p.send("```\ndont\n```"), "```\ndont\n```");

  p.settings.quickDisable = true;
  assert.equal(p.send("  dont  "), "  dont  ");
  p.settings.quickDisable = false;

  p.settings.expandContractions = true;
  assert.equal(p.send("I'm sure"), "I am sure");
  assert.equal(p.send("dont worry"), "do not worry");
  p.settings.expandContractions = false;

  p.settings.fixCapitalization = true;
  assert.equal(p.send("hello world. this is a test. i am here"), "Hello world. this is a test. I am here");
  assert.equal(p.send("hello? this is a test! i am here"), "Hello? This is a test! I am here");
  assert.equal(p.send("hello\nworld"), "Hello\nWorld");
  assert.equal(p.send("i am here"), "I am here");
  p.settings.blockedWords = "hello, http";
  assert.equal(p.send("hello world. http is a link. i am"), "hello world. http is a link. I am");
  p.settings.blockedWords = "";
  p.settings.fixCapitalization = false;

  p.settings.fixPunctuation = true;
  p.setRandom(0);
  assert.equal(p.send("hello world"), "hello world.");
  assert.equal(p.send("hello."), "hello.");
  assert.equal(p.send("hello.\n\nworld\n"), "hello.\n\nworld.");
  assert.equal(p.send("visit https://x.com"), "visit https://x.com");
  assert.equal(p.send("visit www.example.com"), "visit www.example.com");
  assert.equal(p.send("hello   "), "hello.");
  assert.equal(p.send(""), "");
  p.settings.fixPunctuationFrequency = 0;
  assert.equal(p.send("hello"), "hello");
  p.settings.fixPunctuationFrequency = 100;
  p.settings.fixPunctuation = false;

  p.settings.fixApostrophes = false;
  p.settings.fixCapitalization = true;
  assert.equal(p.send("  dont  "), "  Dont  ");
  p.settings.fixApostrophes = true;
  assert.equal(p.send("\u201ci\u201d is quoted"), "\u201ci\u201d is quoted");
  console.log("ok polish-wording");
}

// ---------- grammar-fix ----------
{
  const dictionary = { teh: "the", recieve: "receive" };
  const p = load("grammar-fix", {
    fetch: async () => ({ ok: true, status: 200, json: () => dictionary }),
  });
  assert.deepEqual(p.banner.slice(-1), ["// @permissions messages http"]);
  await tick();
  await tick();
  await tick();
  assert.equal(p.sendHooks.length, 1);
  assert.equal(p.send("  hello  "), "hello");
  assert.equal(p.send(""), "");

  p.settings.autoPunctuation = true;
  assert.equal(p.send("hello"), "hello.");
  assert.equal(p.send("hello.\n"), "hello.");
  assert.equal(p.send("check http://x.com"), "check http://x.com");
  assert.equal(p.send("visit www.x.com"), "visit www.x.com.");
  p.settings.autoPunctuation = false;

  p.settings.autoCapitalization = true;
  assert.equal(p.send("hello. world! test? yes"), "Hello. World! Test? Yes");
  // Upstream's regex upper-cases the letter after every dot, even a dot inside a URL.
  assert.equal(p.send("http://x.com. next"), "http://x.Com. Next");
  p.settings.autoCapitalization = false;

  p.settings.autoWordReplacement = true;
  assert.equal(p.send("teh recieve"), "the receive");
  assert.equal(p.send("TEH recieve"), "the receive");
  assert.equal(p.send("xteh teh"), "xteh the");
  assert.equal(p.send("teh,"), "the,");
  assert.equal(p.send("hi ```teh```"), "hi ```teh```");
  p.settings.autoCapitalization = true;
  p.settings.autoPunctuation = true;
  assert.equal(p.send("teh end"), "The end.");
  p.settings.autoWordReplacement = false;

  const fail = load("grammar-fix", { fetch: async () => { throw new Error("offline"); } });
  await tick();
  await tick();
  await tick();
  assert.equal(fail.sendHooks.length, 0);
  assert.ok(fail.logs.some(l => l[0] === "error" && l[1].includes("could not load dictionary")));

  let finishFetch;
  const pending = new Promise(resolve => { finishFetch = resolve; });
  const closed = load("grammar-fix", { fetch: () => pending });
  closed.unloads.forEach(fn => fn());
  finishFetch({ ok: true, status: 200, json: () => dictionary });
  await tick();
  await tick();
  await tick();
  assert.equal(closed.sendHooks.length, 0);
  console.log("ok grammar-fix");
}

// ---------- chatgpt ----------
{
  const p = load("chatgpt");
  assert.deepEqual(p.banner.slice(-1), ["// @permissions http"]);
  assert.equal(p.settingsSchemas.apiKey.type, "secret");
  assert.equal(p.settingsSchemas.model.type, "select");
  assert.equal(p.settingsSchemas.model.options.length, 10);
  assert.equal(p.settingsSchemas.maxTokens.min, 50);
  assert.equal(p.settingsSchemas.maxTokens.max, 4000);
  assert.equal(p.settingsSchemas.temperature.max, 1);
  assert.deepEqual(plain(p.notes[0]), {
    title: "❌ ChatGPT Plugin",
    body: "API key not configured. Configure your key in the plugin settings.",
  });

  const info = await p.run("chatgpt-info", "");
  assert.equal(
    info.replies.at(-1),
    "🤖 **ChatGPT Configuration**\n\n" +
      "**API Key**: ❌ Not configured or invalid\n" +
      "**Model**: gpt-4o-mini\n" +
      "**Max Tokens**: 500\n" +
      "**Temperature**: 0.7\n" +
      "**Status**: 🟢 Ready\n\n" +
      "⚠️ Configure your API key in the plugin settings."
  );

  assert.equal((await p.run("chatgpt", "", {})).replies.at(-1), "❌ No question provided!");
  assert.equal((await p.run("chatgpt", "", { question: "hello" })).replies.at(-1), "❌ API key not configured or invalid. Configure your key in the ChatGPT plugin settings.");
  assert.equal(p.fetches.length, 0);

  p.settings.apiKey = "sk-test-12345678901234567890";
  p.settings.model = "gpt-4o";
  p.settings.maxTokens = 123.6;
  p.settings.temperature = 0.734;
  p.settings.systemPrompt = "Be brief.";
  const ok = load("chatgpt", {
    settings: { apiKey: "sk-test-12345678901234567890" },
    fetch: async () => ({ ok: true, status: 200, json: () => ({ choices: [{ message: { content: "  Hello there.  " } }] }) }),
  });
  assert.deepEqual(plain(ok.notes[0]), { title: "✅ ChatGPT Plugin", body: "Plugin enabled successfully!" });
  ok.settings.model = "gpt-4o";
  ok.settings.maxTokens = 123.6;
  ok.settings.temperature = 0.734;
  ok.settings.systemPrompt = "Be brief.";
  const answer = await ok.run("chatgpt", "", { question: "Hi?" });
  assert.equal(answer.replies.at(-1), "🤖 **ChatGPT** (gpt-4o):\n\nHello there.");
  assert.deepEqual(plain(ok.notes.at(-1)), { title: "✅ ChatGPT", body: "Response generated successfully" });
  assert.equal(ok.fetches[0].url, "https://api.openai.com/v1/chat/completions");
  assert.equal(ok.fetches[0].init.method, "POST");
  assert.equal(ok.fetches[0].init.headers.Authorization, "Bearer sk-test-12345678901234567890");
  assert.deepEqual(JSON.parse(ok.fetches[0].init.body), {
    model: "gpt-4o",
    messages: [
      { role: "system", content: "Be brief." },
      { role: "user", content: "Hi?" },
    ],
    max_tokens: 124,
    temperature: 0.73,
  });
  const infoOk = await ok.run("chatgpt-info", "");
  assert.ok(infoOk.replies.at(-1).includes("**API Key**: ✅ Configured"));
  assert.ok(infoOk.replies.at(-1).includes("**Model**: gpt-4o"));
  assert.ok(infoOk.replies.at(-1).includes("**Max Tokens**: 123.6"));
  assert.ok(infoOk.replies.at(-1).endsWith("\n\n"));

  let releaseFetch;
  const pending = new Promise(resolve => { releaseFetch = resolve; });
  const slow = load("chatgpt", {
    settings: { apiKey: "sk-test-12345678901234567890" },
    fetch: () => pending,
  });
  const first = slow.run("chatgpt", "", { question: "first" });
  await tick();
  const second = await slow.run("chatgpt", "", { question: "second" });
  assert.equal(second.replies.at(-1), "⏳ A ChatGPT request is already in progress. Please wait...");
  const busyInfo = await slow.run("chatgpt-info", "");
  assert.ok(busyInfo.replies.at(-1).includes("**Status**: ⏳ Processing"));
  releaseFetch({ ok: true, status: 200, json: () => ({ choices: [{ message: { content: "done" } }] }) });
  const firstResult = await first;
  assert.equal(firstResult.replies.at(-1), "🤖 **ChatGPT** (gpt-4o-mini):\n\ndone");
  const readyInfo = await slow.run("chatgpt-info", "");
  assert.ok(readyInfo.replies.at(-1).includes("**Status**: 🟢 Ready"));

  const err401 = load("chatgpt", {
    settings: { apiKey: "sk-test-12345678901234567890" },
    fetch: async () => ({ ok: false, status: 401, json: () => ({ error: { message: "Incorrect API key" } }) }),
  });
  await err401.run("chatgpt", "", { question: "hello" });
  assert.equal(err401.replies.at(-1), "❌ **ChatGPT Error**: API Error (401): Incorrect API key");
  assert.deepEqual(plain(err401.notes.at(-1)), { title: "❌ ChatGPT Error", body: "API Error (401): Incorrect API key" });

  const err429 = load("chatgpt", {
    settings: { apiKey: "sk-test-12345678901234567890" },
    fetch: async () => ({ ok: false, status: 429, json: () => { throw new Error("no json"); } }),
  });
  await err429.run("chatgpt", "", { question: "hello" });
  assert.equal(err429.replies.at(-1), "❌ **ChatGPT Error**: API Error (429): Rate limit reached, please try again later");

  const badShape = load("chatgpt", {
    settings: { apiKey: "sk-test-12345678901234567890" },
    fetch: async () => ({ ok: true, status: 200, json: () => ({ choices: [] }) }),
  });
  await badShape.run("chatgpt", "", { question: "hello" });
  assert.equal(badShape.replies.at(-1), "❌ **ChatGPT Error**: Unexpected response from OpenAI API");

  const quiet = load("chatgpt", {
    settings: { apiKey: "sk-test-12345678901234567890", enableNotifications: false },
    fetch: async () => ({ ok: false, status: 500, json: () => ({}) }),
  });
  const quietNotes = quiet.notes.length;
  await quiet.run("chatgpt", "", { question: "hello" });
  assert.equal(quiet.notes.length, quietNotes);
  assert.equal(quiet.replies.at(-1), "❌ **ChatGPT Error**: API Error (500)");

  const closing = load("chatgpt", { settings: { apiKey: "sk-test-12345678901234567890" } });
  closing.unloads.forEach(fn => fn());
  assert.deepEqual(plain(closing.notes.at(-1)), { title: "✅ ChatGPT Plugin", body: "Plugin disabled" });
  console.log("ok chatgpt");
}

// ---------- clan-switcher ----------
{
  const idle = load("clan-switcher");
  assert.deepEqual(idle.banner.slice(-1), ["// @permissions discord-write"]);
  await tick();
  assert.equal(idle.sleeps.length, 0);
  assert.equal(idle.discordRequests.length, 0);
  assert.ok(idle.logs.some(l => l[0] === "warn" && l[1].includes("no clans configured")));

  const p = load("clan-switcher", { settings: { clans: "111, 222,", intervalSeconds: 5 } });
  assert.deepEqual(p.sleeps, [5000]);
  assert.equal(p.discordRequests.length, 0);
  p.resolveSleep();
  await tick();
  await tick();
  assert.equal(p.discordRequests.length, 1);
  assert.deepEqual(plain(p.discordRequests[0]), {
    method: "put",
    path: "/users/@me/clan",
    body: { identity_enabled: true, identity_guild_id: "111" },
  });
  assert.deepEqual(p.sleeps, [5000, 5000]);
  p.resolveSleep();
  await tick();
  await tick();
  assert.equal(p.discordRequests[1].body.identity_guild_id, "222");
  p.resolveSleep();
  await tick();
  await tick();
  assert.equal(p.discordRequests[2].body.identity_guild_id, "111");
  assert.equal(p.discordRequests.length, 3);

  p.unloads.forEach(fn => fn());
  p.resolveSleep();
  await tick();
  await tick();
  assert.equal(p.discordRequests.length, 3);

  const failing = load("clan-switcher", {
    settings: { clans: "333", intervalSeconds: 2 },
    discordPut: async () => ({ ok: false, status: 403, json: () => ({}) }),
  });
  assert.deepEqual(failing.sleeps, [2000]);
  failing.resolveSleep();
  await tick();
  await tick();
  assert.ok(failing.logs.some(l => l[0] === "warn" && l[1].includes("Discord answered 403 for clan 333")));
  failing.unloads.forEach(fn => fn());

  const zero = load("clan-switcher", { settings: { clans: "444", intervalSeconds: 0 } });
  assert.deepEqual(zero.sleeps, [5000]);
  zero.unloads.forEach(fn => fn());
  console.log("ok clan-switcher");
}

console.log("all MaltCord plugin tests passed");
