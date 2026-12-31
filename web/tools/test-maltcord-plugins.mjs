// Runs the bundled MaltCord plugins against a mocked `phoenix` object that follows
// crates/runtime/phoenix.d.ts: bookmarks, message-reminders, word-count, the text commands,
// wiki-lookup, define, and the outgoing message hooks.
// usage: node web/tools/test-maltcord-plugins.mjs [bundles dir, default web/plugins]
// bundle first: node web/tools/bundle-plugins.ts --out <dir> bookmarks message-reminders word-count bold-text clap-text small-caps vaporwave-text space-out starify leet-text annoiler vibe-check poll-maker ship-calc freaky wiki-lookup define auto-vaporwave embedded-urls grammar write-upper-case polish-wording grammar-fix chatgpt clan-switcher google-that embed-builder fake-indicators wakatime safe-numbers nyaaa abreviation chinese-whispers opsec personify tsundere-talk eval sent-from-my-uname steam-status-sync
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const DIR = (process.argv[2] ?? "web/plugins").replace(/[\\/]+$/, "");
const tick = () => new Promise(r => setImmediate(r));
const flush = async (n = 6) => {
  for (let i = 0; i < n; i++) await tick();
};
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
  const requestHooks = [];
  const headerButtons = [];
  const shortcuts = [];
  const gatewayListeners = [];
  const gatewayEvents = {
    userSettingsProtoUpdate: { event: "userSettingsProtoUpdate" },
  };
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
    platform: opts.platform ?? "windows",
    gateway: "gateway" in opts ? opts.gateway : gatewayEvents,
    on: (sig, listener) => {
      gatewayListeners.push({ sig, listener });
    },
    here: () => opts.here ?? { channelId: null, guildId: null, userId: "me" },
    log: {
      debug: (...a) => logs.push(["debug", a.join(" ")]),
      info: (...a) => logs.push(["info", a.join(" ")]),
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
      addHeaderButton: options => {
        const entry = { ...options, updates: [], removed: false };
        const remover = () => {
          entry.removed = true;
        };
        remover.update = patch => {
          Object.assign(entry, patch);
          entry.updates.push(patch);
        };
        headerButtons.push(entry);
        return remover;
      },
      addShortcut: options => {
        const entry = { ...options, removed: false };
        shortcuts.push(entry);
        return () => {
          entry.removed = true;
        };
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
      post: async (path, body, init) => {
        discordRequests.push({ method: "post", path, body, init });
        if (!opts.discordPost) return { ok: true, status: 200, json: () => ({}) };
        return opts.discordPost(path, body, init);
      },
      onRequest: (filter, handler) => {
        const entry = { filter, handler, removed: false };
        requestHooks.push(entry);
        return () => {
          entry.removed = true;
        };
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
    requestHooks,
    headerButtons,
    shortcuts,
    gatewayEvents,
    gatewayListeners,
    emitGateway: (name, payload) => {
      const sig = gatewayEvents[name];
      for (const entry of gatewayListeners) {
        if (entry.sig === sig) entry.listener(payload);
      }
    },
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
    request: async (method, path, body) => {
      let wireBody = body === undefined ? "" : typeof body === "string" ? body : JSON.stringify(body);
      const makeReq = () => ({
        method,
        path,
        body: wireBody,
        json: () => {
          try {
            return JSON.parse(wireBody);
          } catch {
            return null;
          }
        },
      });
      const barePath = path.split("?")[0];
      for (const entry of requestHooks) {
        if (entry.removed) continue;
        const filter = entry.filter ?? {};
        if (filter.method && filter.method.toLowerCase() !== method.toLowerCase()) continue;
        if (filter.pathPrefix && !barePath.startsWith(filter.pathPrefix)) continue;
        if (filter.pathSuffix && !barePath.endsWith(filter.pathSuffix)) continue;
        if (filter.pathIncludes && !barePath.includes(filter.pathIncludes)) continue;
        const out = await entry.handler(makeReq());
        if (out === false) return { dropped: true, wireBody, json: () => null };
        if (out && out.response !== undefined) return { response: out.response, wireBody, json: () => null };
        if (out && out.body !== undefined) {
          wireBody = typeof out.body === "string" ? out.body : JSON.stringify(out.body);
        }
      }
      return {
        wireBody,
        json: () => {
          try {
            return JSON.parse(wireBody);
          } catch {
            return null;
          }
        },
      };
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

// ---------- google-that ----------
{
  const p = load("google-that");
  assert.deepEqual(p.banner, [
    "// @description Adds a command to send an internet search link",
    "// @version 1.0.0",
    "// @author Samwich, KrystalSkull (Equicord)",
  ]);
  assert.equal(p.settingsSchemas.defaultEngine.type, "select");
  assert.equal(p.settingsSchemas.defaultEngine.default, "Google");
  assert.equal(p.settingsSchemas.defaultEngine.options.length, 10);
  assert.equal(p.settingsSchemas.hyperlink.default, false);
  assert.equal(p.settingsSchemas.embed.default, true);

  let out = await p.run("googlethat", "", { input: "cats & dogs" });
  assert.equal(out.result, "https://www.google.com/search?q=cats%20%26%20dogs");
  assert.equal(out.replies.length, 0);

  const bing = load("google-that", { settings: { defaultEngine: "DuckDuckGo" } });
  out = await bing.run("googlethat", "", { input: "hello world" });
  assert.equal(out.result, "https://duckduckgo.com/?q=hello%20world");

  const custom = load("google-that", {
    settings: { defaultEngine: "Bing", customEngineURL: "https://search.example/?q=" },
  });
  out = await custom.run("googlethat", "", { input: "a b" });
  assert.equal(out.result, "https://search.example/?q=a%20b");

  const link = load("google-that", { settings: { hyperlink: true, embed: true } });
  out = await link.run("googlethat", "", { input: "rust" });
  assert.equal(out.result, "[rust](https://www.google.com/search?q=rust)");

  const bare = load("google-that", { settings: { hyperlink: true, embed: false } });
  out = await bare.run("googlethat", "", { input: "rust" });
  assert.equal(out.result, "[rust](<https://www.google.com/search?q=rust>)");

  const noEmbed = load("google-that", { settings: { hyperlink: false, embed: false } });
  out = await noEmbed.run("googlethat", "", { input: "rust" });
  assert.equal(out.result, "<https://www.google.com/search?q=rust>");

  out = await p.run("googlethat", "hello world", {});
  assert.equal(out.result, "https://www.google.com/search?q=hello%20world");

  const unknown = load("google-that", { settings: { defaultEngine: "Startpage" } });
  out = await unknown.run("googlethat", "", { input: "x" });
  assert.equal(out.result, "https://www.google.com/search?q=x");
  console.log("ok google-that");
}

// ---------- embed-builder ----------
{
  const now = Date.UTC(2026, 0, 2, 3, 4, 5);
  const p = load("embed-builder", { clock: { now } });
  assert.ok(p.banner.includes("// @enabled false"));
  assert.ok(!p.banner.some(l => l.startsWith("// @permissions")));
  assert.equal(p.settingsSchemas.defaultColor.type, "color");
  assert.equal(p.settingsSchemas.defaultColor.default, "#5865F2");
  assert.equal(p.settingsSchemas.autoCopy.default, true);
  assert.equal(p.commands.size, 2);

  let out = await p.run("embedbuild", "", { title: "Hi", description: "Desc" });
  assert.equal(out.result, undefined);
  const embedbuild = out.replies.at(-1);
  assert.ok(embedbuild.endsWith("\n```\n\u2705 Copied to clipboard! Paste into https://discohook.org/"));
  const embedJson = embedbuild.slice("```json\n".length, embedbuild.indexOf("\n```\n"));
  assert.equal(p.copies.at(-1), embedJson);
  assert.deepEqual(JSON.parse(embedJson), {
    embeds: [
      {
        title: "Hi",
        description: "Desc",
        color: 0x5865f2,
        timestamp: "2026-01-02T03:04:05.000Z",
      },
    ],
  });

  out = await p.run("embedbuild", "", {
    title: "Full",
    description: "D",
    color: "#FF0000",
    image: "https://img.example/a.png",
    thumbnail: "https://img.example/t.png",
    footer: "foot",
  });
  const fullJson = out.replies.at(-1).slice("```json\n".length, out.replies.at(-1).indexOf("\n```\n"));
  assert.deepEqual(JSON.parse(fullJson), {
    embeds: [
      {
        title: "Full",
        description: "D",
        color: 16711680,
        timestamp: "2026-01-02T03:04:05.000Z",
        image: { url: "https://img.example/a.png" },
        thumbnail: { url: "https://img.example/t.png" },
        footer: { text: "foot" },
      },
    ],
  });

  out = await p.run("embedfield", "", { title: "T", fields: "Name1:Value1|Name2:Value2|Bad" });
  const fieldJson = out.replies.at(-1).slice("```json\n".length, out.replies.at(-1).indexOf("\n```\n"));
  assert.deepEqual(JSON.parse(fieldJson), {
    embeds: [
      {
        title: "T",
        fields: [
          { name: "Name1", value: "Value1", inline: false },
          { name: "Name2", value: "Value2", inline: false },
          { name: "Bad", value: "Value", inline: false },
        ],
        color: 0x5865f2,
        timestamp: "2026-01-02T03:04:05.000Z",
      },
    ],
  });

  const quiet = load("embed-builder", {
    clock: { now },
    settings: { autoCopy: false, defaultColor: "#00FF00" },
  });
  out = await quiet.run("embedbuild", "", { title: "No copy", description: "D" });
  assert.equal(quiet.copies.length, 0);
  assert.ok(out.replies.at(-1).endsWith("\n```\nCopy this JSON and paste into https://discohook.org/"));
  const quietJson = out.replies.at(-1).slice("```json\n".length, out.replies.at(-1).indexOf("\n```\n"));
  assert.equal(JSON.parse(quietJson).embeds[0].color, 65280);
  console.log("ok embed-builder");
}

// ---------- fake-indicators ----------
{
  const p = load("fake-indicators");
  assert.equal(p.banner.length, 3);
  assert.equal(p.commands.size, 0);
  assert.equal(p.sendHooks.length, 0);
  assert.equal(p.requestHooks.length, 0);
  assert.equal(p.headerButtons.length, 0);
  assert.equal(p.shortcuts.length, 0);
  assert.deepEqual(Object.keys(p.settingsSchemas), []);
  assert.equal(p.unloads.length, 0);
  assert.equal(p.send("hello"), "hello");
  console.log("ok fake-indicators");
}

// ---------- wakatime ----------
{
  const key = "waka_test_key";
  const auth = "Basic " + Buffer.from(key + ":").toString("base64");
  const now = 1700000000000;
  const p = load("wakatime", {
    clock: { now },
    settings: {
      sendHeartbeats: true,
      apiKey: key,
      debug: true,
      machineName: "Rig",
      projectName: "Proj",
    },
    fetch: async () => ({ ok: true, status: 200 }),
  });
  assert.ok(p.banner.includes("// @enabled false"));
  assert.ok(p.banner.includes("// @permissions http"));
  assert.equal(p.settingsSchemas.apiKey.type, "secret");
  assert.equal(p.settingsSchemas.apiKey.default, "");
  assert.deepEqual(p.sleeps, [120000]);
  assert.equal(p.fetches.length, 0);

  p.resolveSleep();
  await flush();
  assert.equal(p.fetches.length, 1);
  assert.equal(p.fetches[0].url, "https://api.wakatime.com/api/v1/users/current/heartbeats");
  const init = plain(p.fetches[0].init);
  assert.equal(init.method, "POST");
  assert.deepEqual(init.headers, {
    Authorization: auth,
    "Content-Type": "application/json",
    "X-Machine-Name": "Rig",
  });
  assert.deepEqual(JSON.parse(init.body), {
    time: 1700000000,
    entity: "Discord",
    type: "app",
    project: "Proj",
    plugin: "testcord/discord-wakatime",
  });
  assert.ok(p.logs.some(l => l[0] === "info" && l[1].includes("heartbeat sent")));
  assert.deepEqual(p.sleeps, [120000, 120000]);

  p.resolveSleep();
  await flush();
  assert.equal(p.fetches.length, 2);

  // Unloading stops the loop and its pending sleep produces no further heartbeat.
  p.unloads.forEach(fn => fn());
  p.resolveSleep();
  await flush();
  assert.equal(p.fetches.length, 2);

  const emptyKey = load("wakatime", {
    settings: { sendHeartbeats: true, apiKey: "" },
    fetch: async () => ({ ok: true, status: 200 }),
  });
  emptyKey.resolveSleep();
  await flush();
  assert.equal(emptyKey.fetches.length, 0);
  emptyKey.unloads.forEach(fn => fn());

  const disabled = load("wakatime", {
    settings: { sendHeartbeats: false, apiKey: key },
    fetch: async () => ({ ok: true, status: 200 }),
  });
  disabled.resolveSleep();
  await flush();
  assert.equal(disabled.fetches.length, 0);
  disabled.unloads.forEach(fn => fn());

  const badKey = load("wakatime", {
    settings: { sendHeartbeats: true, apiKey: "nope" },
    fetch: async () => ({ ok: true, status: 200 }),
  });
  badKey.resolveSleep();
  await flush();
  assert.equal(badKey.fetches.length, 0);
  assert.ok(badKey.logs.some(l => l[0] === "warn" && l[1].includes("invalid API key")));
  badKey.unloads.forEach(fn => fn());

  const badName = load("wakatime", {
    settings: { sendHeartbeats: true, apiKey: key, machineName: "bad\nname" },
    fetch: async () => ({ ok: true, status: 200 }),
  });
  badName.resolveSleep();
  await flush();
  assert.equal(badName.fetches.length, 0);
  assert.ok(badName.logs.some(l => l[0] === "warn" && l[1].includes("at most 200 characters")));
  badName.unloads.forEach(fn => fn());

  const failing = load("wakatime", {
    settings: { sendHeartbeats: true, apiKey: key },
    fetch: async () => ({ ok: false, status: 503 }),
  });
  failing.resolveSleep();
  await flush();
  assert.ok(failing.logs.some(l => l[0] === "warn" && l[1].includes("WakaTime returned HTTP 503")));
  failing.unloads.forEach(fn => fn());

  const throwing = load("wakatime", {
    settings: { sendHeartbeats: true, apiKey: key },
    fetch: async () => {
      throw new Error("offline");
    },
  });
  throwing.resolveSleep();
  await flush();
  assert.ok(throwing.logs.some(l => l[0] === "warn" && l[1].includes("heartbeat failed: offline")));
  throwing.unloads.forEach(fn => fn());
  console.log("ok wakatime");
}

// ---------- safe-numbers ----------
{
  const digit = d => String.fromCodePoint(0x1d7f6 + Number(d));
  const safe = s => s.replace(/\d/g, digit);
  const p = load("safe-numbers");
  assert.equal(p.banner.at(-1), "// @permissions messages discord-write");
  assert.equal(p.headerButtons.length, 1);
  assert.equal(p.headerButtons[0].icon, "res://ic_mana_panel_open");
  assert.equal(p.headerButtons[0].label, "SafeNumbers: ON");
  assert.equal(p.sendHooks.length, 1);
  assert.equal(p.requestHooks.length, 1);
  assert.equal(p.requestHooks[0].filter.method, "PATCH");

  assert.equal(p.send("call 555-1234"), "call " + safe("555-1234"));
  assert.equal(
    p.send("see https://example.com/3 and <@123> 4"),
    "see https://example.com/3 and <@123> " + digit("4")
  );
  assert.equal(p.send("plain"), "plain");

  let res = await p.request("PATCH", "/channels/111/messages/222", { content: "hi 42", flags: 0 });
  assert.deepEqual(res.json(), { content: "hi " + safe("42"), flags: 0 });

  res = await p.request("PATCH", "/channels/111/messages/222?x=1", { content: "7" });
  assert.deepEqual(res.json(), { content: digit("7") });

  res = await p.request("PATCH", "/channels/111/messages/222/extra", { content: "9" });
  assert.deepEqual(res.json(), { content: "9" });

  res = await p.request("POST", "/channels/111/messages", { content: "9" });
  assert.deepEqual(res.json(), { content: "9" });

  res = await p.request("PATCH", "/channels/111/messages/222", { content: "9", flags: 0, embeds: [] });
  assert.equal(res.json().flags, 0);
  assert.deepEqual(res.json().embeds, []);
  assert.equal(p.headerButtons[0].label, "SafeNumbers: ON");

  p.headerButtons[0].onPress();
  assert.equal(p.settings.isActive, false);
  assert.equal(p.headerButtons[0].label, "SafeNumbers: OFF");
  assert.equal(p.send("123"), "123");
  res = await p.request("PATCH", "/channels/111/messages/222", { content: "123" });
  assert.equal(res.json().content, "123");

  p.headerButtons[0].onPress();
  assert.equal(p.settings.isActive, true);
  assert.equal(p.headerButtons[0].label, "SafeNumbers: ON");
  assert.equal(p.send("1"), digit("1"));

  p.unloads.forEach(fn => fn());
  assert.equal(p.sendHooks.length, 0);
  assert.equal(p.requestHooks[0].removed, true);
  assert.equal(p.headerButtons[0].removed, true);
  assert.equal(p.send("5"), "5");
  console.log("ok safe-numbers");
}

// ---------- nyaaa ----------
{
  const base = { faces: false, tildes: true, stutter: false, edits: true };
  const p = load("nyaaa", { random: 0, settings: base });
  assert.equal(p.banner.at(-1), "// @permissions messages discord-write");
  assert.equal(p.headerButtons.length, 1);
  assert.equal(p.headerButtons[0].label, "Nyaaa mode: On");

  let out = await p.run("nyaaa", "", { message: "hello you" });
  assert.equal(out.result, "hewwo nyu~");
  out = await p.run("nyaaa", "", { message: "   " });
  assert.equal(out.result, "   ");

  assert.equal(p.send("hello you"), "hewwo nyu~");
  assert.equal(p.send("\\hello you"), "hello you");
  assert.equal(p.send("/nyaaa hello"), "/nyaaa hello");
  assert.equal(p.send("!atwas"), "atwas-chan~");
  assert.equal(p.send("!name Bob"), "Bob-chan~");
  assert.equal(p.send("Check https://example.com/hello :cat: `hello`"), "Check https://example.com/hello :cat: `hello`~");

  let res = await p.request("PATCH", "/channels/1/messages/2", { content: "hello you" });
  assert.equal(res.json().content, "hewwo nyu~");
  res = await p.request("PATCH", "/channels/1/messages/2/extra", { content: "hello" });
  assert.equal(res.json().content, "hello");
  res = await p.request("POST", "/channels/1/messages", { content: "hello" });
  assert.equal(res.json().content, "hello");

  p.headerButtons[0].onPress();
  assert.equal(p.settings.nyaaMode, false);
  assert.equal(p.headerButtons[0].label, "Nyaaa mode: Off");
  assert.equal(p.send("hello"), "hello");
  res = await p.request("PATCH", "/channels/1/messages/2", { content: "hello" });
  assert.equal(res.json().content, "hello");
  assert.equal(p.send("!atwas"), "atwas-chan~");
  p.headerButtons[0].onPress();
  assert.equal(p.settings.nyaaMode, true);
  assert.equal(p.headerButtons[0].label, "Nyaaa mode: On");

  const noEdits = load("nyaaa", { random: 0, settings: { ...base, edits: false } });
  assert.equal(noEdits.send("hello"), "hewwo~");
  res = await noEdits.request("PATCH", "/channels/1/messages/2", { content: "hello" });
  assert.equal(res.json().content, "hello");
  noEdits.unloads.forEach(fn => fn());

  const faces = load("nyaaa", { random: 0, settings: { faces: true, tildes: true, stutter: false } });
  assert.equal(faces.send("hello you"), "hewwo nyu~ (>~<)");
  assert.equal(faces.send("!atwas"), "atwas-chan~ (>~<)");
  out = await faces.run("nyaaa", "", { message: "hello you" });
  assert.equal(out.result, "hewwo nyu~ (>~<)");
  faces.unloads.forEach(fn => fn());

  p.unloads.forEach(fn => fn());
  assert.equal(p.sendHooks.length, 0);
  assert.equal(p.requestHooks[0].removed, true);
  assert.equal(p.headerButtons[0].removed, true);
  console.log("ok nyaaa");
}

// ---------- abreviation ----------
{
  const p = load("abreviation");
  assert.equal(p.banner.at(-1), "// @permissions messages");
  assert.equal(p.shortcuts.length, 1);
  assert.equal(p.shortcuts[0].key, "a");
  assert.equal(p.shortcuts[0].ctrl, true);
  assert.equal(p.shortcuts[0].shift, true);
  assert.equal(p.shortcuts[0].alt, false);
  assert.ok(p.logs.some(l => l[0] === "info" && l[1].includes("abbreviations loaded")));

  assert.equal(p.send("btw u ok?"), "by the way you ok?");
  assert.equal(p.send("btw!"), "by the way!");
  assert.equal(p.send("BTW"), "by the way");
  assert.equal(p.send("plain text"), "plain text");
  assert.equal(p.send("   "), "   ");

  const beforeToggleNotes = p.notes.length;
  p.shortcuts[0].run();
  assert.equal(p.settings.isEnabled, true);
  assert.ok(p.logs.some(l => l[0] === "info" && l[1].includes("Plugin disabled via keybind")));
  assert.deepEqual(plain(p.notes.at(-1)), {
    title: "\u274c Abbreviation disabled",
    body: "Abbreviations will no longer be expanded",
  });
  assert.equal(p.notes.length, beforeToggleNotes + 1);
  assert.equal(p.send("btw"), "btw");

  p.shortcuts[0].run();
  assert.deepEqual(plain(p.notes.at(-1)), {
    title: "\u2705 Abbreviation enabled",
    body: "Abbreviations will be expanded",
  });
  assert.equal(p.send("btw"), "by the way");

  const quiet = load("abreviation", { settings: { showToggleNotification: false } });
  quiet.shortcuts[0].run();
  assert.equal(quiet.notes.length, 0);
  assert.equal(quiet.send("btw"), "btw");

  const caseSensitive = load("abreviation", { settings: { caseSensitive: true } });
  assert.equal(caseSensitive.send("BTW btw"), "BTW by the way");

  const custom = load("abreviation", {
    settings: { customAbbreviations: "u=you all|idk=no idea" },
  });
  assert.equal(custom.send("u idk"), "you all no idea");

  const alt = load("abreviation", { settings: { toggleKeybind: "alt+b" } });
  assert.deepEqual(
    { key: alt.shortcuts[0].key, ctrl: alt.shortcuts[0].ctrl, shift: alt.shortcuts[0].shift, alt: alt.shortcuts[0].alt },
    { key: "b", ctrl: false, shift: false, alt: true }
  );

  const invalidMods = load("abreviation", { settings: { toggleKeybind: "shift+a" } });
  assert.equal(invalidMods.shortcuts.length, 0);
  assert.ok(invalidMods.logs.some(l => l[0] === "warn" && l[1].includes("needs ctrl or alt")));

  const invalidKey = load("abreviation", { settings: { toggleKeybind: "ctrl+" } });
  assert.equal(invalidKey.shortcuts.length, 0);
  assert.ok(invalidKey.logs.some(l => l[0] === "warn" && l[1].includes("no key")));

  const disabled = load("abreviation", { settings: { isEnabled: false } });
  assert.equal(disabled.send("btw"), "btw");

  const noisy = load("abreviation", { settings: { showNotifications: true } });
  assert.equal(plain(noisy.notes.at(-1)).title, "\u{1f4dd} Abbreviation enabled");
  noisy.send("btw");
  assert.deepEqual(plain(noisy.notes.at(-1)), {
    title: "\u{1f4dd} Abbreviation",
    body: 'Expansions: "btw" \u2192 "by the way"',
  });

  const closing = load("abreviation", { settings: { showNotifications: true } });
  const notesBeforeClose = closing.notes.length;
  closing.unloads.forEach(fn => fn());
  assert.equal(closing.sendHooks.length, 0);
  assert.equal(closing.shortcuts[0].removed, true);
  assert.ok(closing.logs.some(l => l[0] === "info" && l[1].includes("Abbreviation plugin stopped")));
  assert.deepEqual(plain(closing.notes.at(-1)), {
    title: "\u{1f4dd} Abbreviation disabled",
    body: "Plugin stopped",
  });
  assert.equal(closing.notes.length, notesBeforeClose + 1);
  closing.send("btw");
  console.log("ok abreviation");
}

// ---------- chinese-whispers ----------
{
  const p = load("chinese-whispers", {
    settings: { intensity: 2, shuffle: false },
    fetch: async url => {
      const q = new URL(url).searchParams.get("q");
      const next = { "hello world": "one", one: "two", two: "three" }[q] ?? q;
      return { ok: true, status: 200, json: () => ({ sentences: [{ trans: next }] }) };
    },
  });
  assert.equal(p.banner.at(-1), "// @permissions http discord-write");
  assert.equal(p.settingsSchemas.intensity.type, "slider");
  assert.equal(p.settingsSchemas.intensity.min, 1);
  assert.equal(p.settingsSchemas.intensity.max, 108);
  assert.equal(p.requestHooks.length, 1);
  assert.equal(p.requestHooks[0].filter.method, "POST");

  let res = await p.request("POST", "/channels/123/messages", { content: "hello world", nonce: "1" });
  assert.equal(p.fetches.length, 3);
  assert.equal(
    p.fetches[0].url,
    "https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=en&dt=t&dj=1&q=hello%20world"
  );
  assert.ok(p.fetches[1].url.includes("sl=en&tl=af&"));
  assert.ok(p.fetches[1].url.endsWith("&q=one"));
  assert.ok(p.fetches[2].url.includes("sl=af&tl=en&"));
  assert.ok(p.fetches[2].url.endsWith("&q=two"));
  assert.equal(res.json().content, "three");
  assert.equal(res.json().nonce, "1");

  await p.request("POST", "/channels/123/typing", { content: "hello" });
  await p.request("POST", "/channels/123/messages/456", { content: "hello" });
  await p.request("PATCH", "/channels/123/messages/789", { content: "hello" });
  res = await p.request("POST", "/channels/123/messages", { flags: 0 });
  assert.equal(p.fetches.length, 3);
  assert.equal(res.json().flags, 0);

  const failing = load("chinese-whispers", {
    settings: { intensity: 1, shuffle: false },
    fetch: async () => {
      throw new Error("offline");
    },
  });
  res = await failing.request("POST", "/channels/123/messages", { content: "hello" });
  assert.equal(res.json().content, "hello");
  assert.ok(failing.logs.some(l => l[0] === "warn" && l[1].includes("chinese-whispers: offline")));

  const badStatus = load("chinese-whispers", {
    settings: { intensity: 1, shuffle: false },
    fetch: async () => ({ ok: false, status: 500, json: () => ({}) }),
  });
  res = await badStatus.request("POST", "/channels/123/messages", { content: "hello" });
  assert.equal(res.json().content, "hello");
  assert.ok(badStatus.logs.some(l => l[0] === "warn" && l[1].includes("Failed to translate from auto to en: 500")));

  const shuf = load("chinese-whispers", {
    settings: { intensity: 2, shuffle: true },
    random: (() => {
      let i = 0;
      return () => (i++ % 2 === 0 ? 0.9 : 0.1);
    })(),
    fetch: async () => ({ ok: true, status: 200, json: () => ({ sentences: [{ trans: "x" }] }) }),
  });
  await shuf.request("POST", "/channels/123/messages", { content: "hi" });
  assert.ok(shuf.fetches[0].url.includes("sl=auto&tl=af&"));
  const firstFetchCount = shuf.fetches.length;
  await shuf.request("POST", "/channels/123/messages", { content: "hi" });
  assert.equal(shuf.fetches.length, firstFetchCount + 3);
  assert.ok(shuf.fetches[firstFetchCount].url.includes("sl=auto&tl=af&"));

  const fetchesBeforeUnload = p.fetches.length;
  p.unloads.forEach(fn => fn());
  assert.equal(p.requestHooks[0].removed, true);
  res = await p.request("POST", "/channels/123/messages", { content: "hello" });
  assert.equal(res.json().content, "hello");
  assert.equal(p.fetches.length, fetchesBeforeUnload);
  console.log("ok chinese-whispers");
}

// ---------- opsec ----------
{
  const p = load("opsec");
  assert.equal(p.banner.at(-1), "// @permissions messages");
  assert.equal(Object.keys(p.settingsSchemas).length, 12);
  for (const [key, spec] of Object.entries(p.settingsSchemas)) {
    assert.ok(spec.title, `missing title on ${key}`);
  }
  assert.equal(p.settingsSchemas.enable.default, true);
  assert.equal(p.sendHooks.length, 1);

  assert.equal(p.send("dont   do that"), "Don't do that.");
  assert.equal(p.send("DONT DO THAT"), "Don't do that.");
  assert.equal(p.send("i cant believe its 2024"), "I can't believe it's 2024.");
  assert.equal(p.send("zman1064 is here"), "Dumbass is here.");
  assert.equal(p.send("hello world"), "Hello world.");
  assert.equal(p.send("/dont do that"), "/dont do that");
  assert.equal(p.send(""), "");

  const off = load("opsec", { settings: { enable: false } });
  assert.equal(off.send("dont do that"), "dont do that");

  const spaces = load("opsec", { settings: { fixSpaces: false } });
  assert.equal(spaces.send("hello  world"), "Hello  world.");

  const custom = load("opsec", { settings: { customReplacements: "foo=bar" } });
  assert.equal(custom.send("foo is foo"), "Bar is bar.");

  const italianOn = load("opsec", { settings: { enableItalian: true } });
  assert.equal(italianOn.send("ciao perche"), "Ciao! Perché.");

  const italianOff = load("opsec");
  assert.equal(italianOff.send("ciao perche"), "Ciao perche.");
  assert.equal(p.send("this is fine"), "This is fine.");

  p.unloads.forEach(fn => fn());
  assert.equal(p.sendHooks.length, 0);
  assert.equal(p.send("hello"), "hello");
  console.log("ok opsec");
}

// ---------- personify ----------
{
  const p = load("personify", {
    settings: { provider: "groq", groqApiKey: "gsk_test", groqModel: "llama-3.1-8b-instant" },
    fetch: async () => ({
      ok: true,
      status: 200,
      text: () => "",
      json: () => ({ choices: [{ message: { content: "  hi there  " } }] }),
    }),
  });
  assert.equal(p.banner.at(-1), "// @permissions http discord-write");
  assert.ok(p.banner.includes("// @enabled false"));
  assert.equal(p.settingsSchemas.groqApiKey.type, "secret");
  assert.equal(p.settingsSchemas.customApiKey.type, "secret");
  assert.equal(p.settingsSchemas.provider.default, "groq");
  assert.equal(p.settingsSchemas.groqModel.default, "llama-3.1-8b-instant");
  assert.equal(p.settingsSchemas.rewriteEnabled.default, true);
  for (const [key, spec] of Object.entries(p.settingsSchemas)) assert.ok(spec.title, `missing title on ${key}`);
  assert.equal(p.requestHooks.length, 1);
  assert.deepEqual(plain(p.requestHooks[0].filter), { method: "POST", pathPrefix: "/channels/" });

  let res = await p.request("POST", "/channels/123/messages", { content: "hello", nonce: "1" });
  assert.equal(res.json().content, "hi there");
  assert.equal(res.json().nonce, "1");
  assert.equal(p.fetches.length, 1);
  const f = p.fetches[0];
  assert.equal(f.url, "https://api.groq.com/openai/v1/chat/completions");
  assert.equal(f.init.method, "POST");
  assert.equal(f.init.headers.Authorization, "Bearer gsk_test");
  const sent = JSON.parse(f.init.body);
  assert.equal(sent.model, "llama-3.1-8b-instant");
  assert.equal(sent.temperature, 0.7);
  assert.equal(sent.max_tokens, 512);
  assert.equal(sent.messages[0].role, "system");
  assert.match(sent.messages[0].content, /playful/);
  assert.deepEqual(plain(sent.messages[1]), { role: "user", content: "hello" });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(p.sleeps.at(-1), 100);

  p.fetches.length = 0;
  res = await p.request("POST", "/channels/123/messages", { content: "/skip me" });
  assert.equal(res.json().content, "/skip me");
  res = await p.request("POST", "/channels/123/messages", { content: "```js\nx\n```" });
  assert.equal(res.json().content, "```js\nx\n```");
  res = await p.request("POST", "/channels/123/typing", { content: "hello" });
  assert.equal(res.wireBody, "{\"content\":\"hello\"}");
  res = await p.request("PATCH", "/channels/123/messages/1", { content: "hello" });
  assert.equal(res.json().content, "hello");
  assert.equal(p.fetches.length, 0);

  const off = load("personify", {
    settings: { provider: "groq", groqApiKey: "gsk_test", rewriteEnabled: false },
    fetch: async () => {
      throw new Error("should not fetch");
    },
  });
  res = await off.request("POST", "/channels/123/messages", { content: "hello" });
  assert.equal(res.json().content, "hello");
  assert.equal(off.fetches.length, 0);

  const missing = load("personify", {
    settings: { provider: "groq", groqApiKey: "" },
    fetch: async () => {
      throw new Error("should not fetch");
    },
  });
  res = await missing.request("POST", "/channels/123/messages", { content: "hello" });
  assert.equal(res.json().content, "hello");
  assert.equal(missing.fetches.length, 0);
  assert.ok(missing.logs.some(([, line]) => line.includes("Missing Groq API key")));

  const bad = load("personify", {
    settings: { provider: "groq", groqApiKey: "gsk_test" },
    fetch: async () => ({ ok: false, status: 500, text: () => "server down", json: () => ({}) }),
  });
  res = await bad.request("POST", "/channels/123/messages", { content: "hello" });
  assert.equal(res.json().content, "hello");
  assert.ok(bad.logs.some(([, line]) => line.includes("Groq API 500")));
  assert.ok(bad.logs.every(([, line]) => !line.includes("gsk_test")));

  const thrown = load("personify", {
    settings: { provider: "groq", groqApiKey: "gsk_secret" },
    fetch: async () => {
      throw new Error("network down");
    },
  });
  res = await thrown.request("POST", "/channels/123/messages", { content: "hello" });
  assert.equal(res.json().content, "hello");
  assert.ok(thrown.logs.some(([, line]) => line.includes("network down")));
  assert.ok(thrown.logs.every(([, line]) => !line.includes("gsk_secret")));

  const unknown = load("personify", {
    settings: { provider: "elsewhere" },
    fetch: async () => {
      throw new Error("should not fetch");
    },
  });
  res = await unknown.request("POST", "/channels/123/messages", { content: "hello" });
  assert.equal(res.json().content, "hello");
  assert.equal(unknown.fetches.length, 0);
  assert.ok(unknown.logs.some(([, line]) => line.includes("Unknown AI provider: elsewhere")));

  const long = load("personify", {
    settings: { provider: "groq", groqApiKey: "gsk_test" },
    fetch: async () => ({
      ok: true,
      status: 200,
      text: () => "",
      json: () => ({ choices: [{ message: { content: "x".repeat(1200) } }] }),
    }),
  });
  res = await long.request("POST", "/channels/123/messages", { content: "hello" });
  assert.equal(res.json().content, "hello");

  const custom = load("personify", {
    settings: {
      provider: "custom",
      customBaseUrl: "https://example.test/v1/",
      customApiKey: "abc",
      customModel: "my-model",
    },
    fetch: async () => ({
      ok: true,
      status: 200,
      text: () => JSON.stringify({ choices: [{ message: { content: "custom reply" } }] }),
      json: () => ({}),
    }),
  });
  res = await custom.request("POST", "/channels/123/messages", { content: "hello" });
  assert.equal(res.json().content, "custom reply");
  assert.equal(custom.fetches[0].url, "https://example.test/v1/chat/completions");
  assert.equal(custom.fetches[0].init.headers.Authorization, "Bearer abc");
  assert.equal(JSON.parse(custom.fetches[0].init.body).model, "my-model");

  const customPlain = load("personify", {
    settings: { provider: "custom", customBaseUrl: "https://example.test/v1", customModel: "my-model" },
    fetch: async () => ({ ok: true, status: 200, text: () => "plain reply", json: () => ({}) }),
  });
  res = await customPlain.request("POST", "/channels/123/messages", { content: "hello" });
  assert.equal(res.json().content, "plain reply");
  assert.equal(customPlain.fetches[0].init.headers.Authorization, undefined);

  const customMissing = load("personify", {
    settings: { provider: "custom", customBaseUrl: "", customModel: "my-model" },
    fetch: async () => {
      throw new Error("should not fetch");
    },
  });
  res = await customMissing.request("POST", "/channels/123/messages", { content: "hello" });
  assert.equal(res.json().content, "hello");
  assert.equal(customMissing.fetches.length, 0);
  assert.ok(customMissing.logs.some(([, line]) => line.includes("Missing custom provider base URL")));

  const modelMissing = load("personify", {
    settings: { provider: "custom", customBaseUrl: "https://example.test/v1", customModel: "   " },
    fetch: async () => {
      throw new Error("should not fetch");
    },
  });
  res = await modelMissing.request("POST", "/channels/123/messages", { content: "hello" });
  assert.equal(res.json().content, "hello");
  assert.equal(modelMissing.fetches.length, 0);
  assert.ok(modelMissing.logs.some(([, line]) => line.includes("Missing custom provider model")));

  p.unloads.forEach(fn => fn());
  assert.equal(p.requestHooks[0].removed, true);
  res = await p.request("POST", "/channels/123/messages", { content: "hello" });
  assert.equal(res.json().content, "hello");
  console.log("ok personify");
}

// ---------- tsundere-talk ----------
{
  const p = load("tsundere-talk", {
    settings: {
      provider: "groq",
      groqApiKey: "gsk_test",
      groqModel: "llama-3.1-8b-instant",
      intensity: "normal",
      appendTilde: true,
    },
    fetch: async () => ({
      ok: true,
      status: 200,
      text: () => "",
      json: () => ({ choices: [{ message: { content: "```\n\"B-baka~\"```" } }] }),
    }),
  });
  assert.equal(p.banner.at(-1), "// @permissions http discord-write");
  assert.equal(p.settingsSchemas.groqApiKey.type, "secret");
  assert.equal(p.settingsSchemas.customApiKey.type, "secret");
  assert.equal(p.settingsSchemas.provider.default, "groq");
  assert.equal(p.settingsSchemas.intensity.default, "soft");
  assert.equal(p.settingsSchemas.appendTilde.default, true);
  for (const [key, spec] of Object.entries(p.settingsSchemas)) assert.ok(spec.title, `missing title on ${key}`);
  assert.equal(p.requestHooks.length, 1);
  assert.equal(p.headerButtons.length, 1);
  const btn = p.headerButtons[0];
  assert.equal(btn.icon, "res://ic_mana_chat_speak");
  assert.equal(btn.label, "Tsundere Talk: On");

  btn.onPress();
  assert.equal(p.settings.rewriteEnabled, false);
  assert.equal(btn.label, "Tsundere Talk: Off");
  assert.equal(btn.updates.length, 1);
  let res = await p.request("POST", "/channels/123/messages", { content: "hello", nonce: "1" });
  assert.equal(res.json().content, "hello");
  assert.equal(p.fetches.length, 0);

  btn.onPress();
  assert.equal(btn.label, "Tsundere Talk: On");
  res = await p.request("POST", "/channels/123/messages", { content: "hello", nonce: "1" });
  assert.equal(res.json().content, "B-baka~");
  assert.equal(res.json().nonce, "1");
  assert.equal(p.fetches.length, 1);
  assert.equal(p.fetches[0].url, "https://api.groq.com/openai/v1/chat/completions");
  const sent = JSON.parse(p.fetches[0].init.body);
  assert.equal(sent.model, "llama-3.1-8b-instant");
  assert.equal(sent.temperature, 0.85);
  assert.equal(sent.max_tokens, 300);
  assert.match(sent.messages[0].content, /clearly tsundere/i);
  assert.match(sent.messages[0].content, /trailing ~/);
  assert.deepEqual(plain(sent.messages[1]), { role: "user", content: "hello" });

  p.fetches.length = 0;
  res = await p.request("POST", "/channels/123/messages", { content: "use `code`" });
  assert.equal(res.json().content, "use `code`");
  res = await p.request("POST", "/channels/123/messages", { content: "   " });
  assert.equal(res.json().content, "   ");
  res = await p.request("POST", "/channels/123/typing", { content: "hello" });
  assert.equal(res.json().content, "hello");
  res = await p.request("PATCH", "/channels/123/messages/1", { content: "hello" });
  assert.equal(res.json().content, "hello");
  assert.equal(p.fetches.length, 0);

  const long = load("tsundere-talk", {
    settings: { provider: "groq", groqApiKey: "gsk_test" },
    fetch: async () => ({
      ok: true,
      status: 200,
      text: () => "",
      json: () => ({ choices: [{ message: { content: "x".repeat(100) } }] }),
    }),
  });
  res = await long.request("POST", "/channels/1/messages", { content: "hi" });
  assert.equal(res.json().content, "hi");

  const bad = load("tsundere-talk", {
    settings: { provider: "groq", groqApiKey: "gsk_test" },
    fetch: async () => ({ ok: false, status: 429, text: () => "rate limited", json: () => ({}) }),
  });
  res = await bad.request("POST", "/channels/1/messages", { content: "hello" });
  assert.equal(res.json().content, "hello");
  assert.ok(bad.logs.some(([level, line]) => level === "warn" && line.includes("429")));
  assert.ok(bad.logs.every(([, line]) => !line.includes("gsk_test")));

  const thrown = load("tsundere-talk", {
    settings: { provider: "groq", groqApiKey: "gsk_secret" },
    fetch: async () => {
      throw new Error("network down");
    },
  });
  res = await thrown.request("POST", "/channels/1/messages", { content: "hello" });
  assert.equal(res.json().content, "hello");
  assert.ok(thrown.logs.some(([level, line]) => level === "warn" && line.includes("network down")));
  assert.ok(thrown.logs.every(([, line]) => !line.includes("gsk_secret")));

  const noTilde = load("tsundere-talk", {
    settings: { provider: "groq", groqApiKey: "gsk_test", intensity: "extra", appendTilde: false },
    fetch: async () => ({
      ok: true,
      status: 200,
      text: () => "",
      json: () => ({ choices: [{ message: { content: "\"Sure\"" } }] }),
    }),
  });
  res = await noTilde.request("POST", "/channels/1/messages", { content: "hello" });
  assert.equal(res.json().content, "Sure");
  const noTildePrompt = JSON.parse(noTilde.fetches[0].init.body).messages[0].content;
  assert.match(noTildePrompt, /very tsundere/i);
  assert.match(noTildePrompt, /Do not add trailing tildes/);

  const custom = load("tsundere-talk", {
    settings: { provider: "custom", customBaseUrl: "https://ai.test/v1", customModel: "my-model" },
    fetch: async () => ({ ok: true, status: 200, text: () => "Hi there", json: () => ({}) }),
  });
  res = await custom.request("POST", "/channels/1/messages", { content: "hello" });
  assert.equal(res.json().content, "Hi there");
  assert.equal(custom.fetches[0].url, "https://ai.test/v1/chat/completions");
  assert.equal(JSON.parse(custom.fetches[0].init.body).model, "my-model");
  assert.equal(custom.fetches[0].init.headers.Authorization, undefined);

  const customMissing = load("tsundere-talk", {
    settings: { provider: "custom", customBaseUrl: "", customModel: "my-model" },
    fetch: async () => {
      throw new Error("should not fetch");
    },
  });
  res = await customMissing.request("POST", "/channels/1/messages", { content: "hello" });
  assert.equal(res.json().content, "hello");
  assert.equal(customMissing.fetches.length, 0);
  assert.ok(customMissing.logs.some(([level, line]) => level === "warn" && line.includes("Missing custom provider base URL")));

  p.unloads.forEach(fn => fn());
  assert.equal(p.requestHooks[0].removed, true);
  assert.equal(btn.removed, true);
  console.log("ok tsundere-talk");
}

// ---------- eval ----------
{
  const p = load("eval");
  assert.equal(p.banner.at(-1), "// @permissions discord-write");
  assert.ok(p.commands.has("eval"));
  assert.equal(p.commands.has("native-eval"), false);
  assert.match(p.commands.get("eval").description, /at your own risk/);

  let out = await p.run("eval", "", { code: "1 + 2" });
  assert.equal(out.result, undefined);
  assert.equal(p.replies.length, 1);
  assert.equal(p.replies[0], "```\n1 + 2\n```\n```js\n3\n```");

  out = await p.run("eval", "", { code: "return await Promise.resolve(7)" });
  assert.equal(p.replies.length, 2);
  assert.match(p.replies[1], /return await Promise\.resolve\(7\)/);
  assert.ok(p.replies[1].includes("```js\n7\n```"));

  out = await p.run("eval", "", { code: "throw new Error('boom')" });
  assert.equal(p.replies.length, 3);
  assert.ok(p.replies.at(-1).includes("Error: boom"));

  out = await p.run("eval", "", { code: "```js\n2 * 3\n```" });
  assert.ok(p.replies.at(-1).includes("```js\n6\n```"));

  out = await p.run("eval", "2 + 2", {});
  assert.ok(p.replies.at(-1).includes("```js\n4\n```"));

  const before = p.discordRequests.length;
  const repliesBefore = p.replies.length;
  out = await p.run("eval", "", { code: "'posted'", send: true });
  assert.equal(p.discordRequests.length, before + 1);
  const posted = p.discordRequests.at(-1);
  assert.equal(posted.method, "post");
  assert.equal(posted.path, "/channels/c1/messages");
  assert.ok(posted.body.content.includes("```js\nposted\n```"));
  assert.equal(p.replies.length, repliesBefore);

  out = await p.run("eval", "", { code: "'string send'", send: "true" });
  assert.equal(p.discordRequests.length, before + 2);
  assert.ok(p.discordRequests.at(-1).body.content.includes("```js\nstring send\n```"));
  assert.equal(p.replies.length, repliesBefore);

  await p.run("eval", "", { code: "({ a: 1, b: [2] })" });
  assert.ok(p.replies.at(-1).includes("```js\n{\n  \"a\": 1,\n  \"b\": [\n    2\n  ]\n}\n```"));

  await p.run("eval", "", { code: "undefined" });
  assert.ok(p.replies.at(-1).includes("```js\nundefined\n```"));

  await p.run("eval", "", { code: "(() => 1)" });
  assert.ok(p.replies.at(-1).includes("```js\n() => 1\n```"));

  await p.run("eval", "", {});
  assert.ok(p.replies.at(-1).includes("```js\nundefined\n```"));

  await p.run("eval", "", { code: "'```'" });
  assert.ok(p.replies.at(-1).includes("````\n'```'\n````"));
  assert.ok(p.replies.at(-1).includes("````js\n```\n````"));

  await p.run("eval", "", { code: "'y'.repeat(2500)" });
  const truncated = p.replies.at(-1);
  assert.ok(truncated.length <= 2000);
  assert.match(truncated, /\n\.\.\. output truncated, \d+ characters total$/);
  console.log("ok eval");
}

// ---------- sent-from-my-uname ----------
{
  const p = load("sent-from-my-uname", { platform: "windows" });
  assert.equal(p.banner.at(-1), "// @permissions discord-write");
  assert.equal(Object.keys(p.settingsSchemas).length, 1);
  assert.ok(p.settingsSchemas.channelWhitelist.title);

  let res = await p.request("POST", "/channels/123/messages", { content: "hello", nonce: "1" });
  assert.equal(res.json().content, "hello\n\nSent from my windows");
  assert.equal(res.json().nonce, "1");

  res = await p.request("POST", "/channels/123/messages?wait=true", { content: "nouname hello" });
  assert.equal(res.json().content, "hello");

  res = await p.request("POST", "/channels/123/messages", { content: "nouname" });
  assert.equal(res.json().content, "nouname\n\nSent from my windows");
  res = await p.request("POST", "/channels/123/messages", { content: "say nouname hello" });
  assert.equal(res.json().content, "say nouname hello\n\nSent from my windows");
  res = await p.request("POST", "/channels/123/messages", { nonce: "2" });
  assert.equal(res.json().nonce, "2");
  assert.equal(res.json().content, undefined);
  res = await p.request("POST", "/channels/123/messages", { content: 5 });
  assert.equal(res.json().content, 5);
  res = await p.request("POST", "/channels/123/typing", { content: "hi" });
  assert.equal(res.json().content, "hi");

  res = await p.request("PATCH", "/channels/123/messages/1", { content: "hello" });
  assert.equal(res.json().content, "hello");

  const scoped = load("sent-from-my-uname", {
    platform: "android",
    settings: { channelWhitelist: "111, 222" },
  });
  res = await scoped.request("POST", "/channels/111/messages", { content: "hey" });
  assert.equal(res.json().content, "hey\n\nSent from my android");
  res = await scoped.request("POST", "/channels/333/messages", { content: "hey" });
  assert.equal(res.json().content, "hey");

  p.unloads.forEach(fn => fn());
  assert.equal(p.requestHooks[0].removed, true);
  res = await p.request("POST", "/channels/123/messages", { content: "hello" });
  assert.equal(res.json().content, "hello");
  console.log("ok sent-from-my-uname");
}

// ---------- steam-status-sync ----------
function protoVarint(value) {
  const out = [];
  let n = value;
  do {
    let byte = n & 0x7f;
    n >>>= 7;
    if (n) byte |= 0x80;
    out.push(byte);
  } while (n);
  return Buffer.from(out);
}

function protoBytes(field, payload) {
  return Buffer.concat([protoVarint(field * 8 + 2), protoVarint(payload.length), payload]);
}

function settingsProto(status, show, extraTop) {
  const inner = [];
  if (status !== undefined) inner.push(protoBytes(1, protoBytes(1, Buffer.from(status))));
  if (show !== undefined) inner.push(protoBytes(3, Buffer.from([0x08, show ? 1 : 0])));
  const top = [protoBytes(11, Buffer.concat(inner))];
  if (extraTop) top.push(extraTop);
  return Buffer.concat(top).toString("base64");
}

function settingsUpdate(proto, partial = true) {
  return { settings: { type: 1, proto }, partial };
}

{
  const p = load("steam-status-sync");
  assert.equal(p.banner.at(-1), "// @permissions gateway links");
  assert.ok(p.banner.includes("// @platform desktop"));
  assert.equal(Object.keys(p.settingsSchemas).length, 5);
  for (const [key, spec] of Object.entries(p.settingsSchemas)) assert.ok(spec.title, `missing title on ${key}`);
  assert.equal(p.settingsSchemas.onlineStatus.default, "online");
  assert.equal(p.settingsSchemas.idleStatus.default, "away");
  assert.equal(p.settingsSchemas.dndStatus.default, "none");
  assert.equal(p.settingsSchemas.invisibleStatus.default, "invisible");
  assert.equal(p.settingsSchemas.goInvisibleIfActivityIsHidden.default, false);
  assert.equal(p.gatewayListeners.length, 1);
  assert.equal(p.gatewayListeners[0].sig, p.gatewayEvents.userSettingsProtoUpdate);

  p.emitGateway("userSettingsProtoUpdate", settingsUpdate(settingsProto("online", true)));
  assert.deepEqual(p.opened, ["steam://friends/status/online"]);
  p.opened.length = 0;
  p.emitGateway("userSettingsProtoUpdate", settingsUpdate(settingsProto("idle", true)));
  assert.deepEqual(p.opened, ["steam://friends/status/away"]);
  p.opened.length = 0;
  p.emitGateway("userSettingsProtoUpdate", settingsUpdate(settingsProto("dnd", true)));
  assert.deepEqual(p.opened, []);
  p.emitGateway("userSettingsProtoUpdate", settingsUpdate(settingsProto("invisible", true)));
  assert.deepEqual(p.opened, ["steam://friends/status/invisible"]);

  const custom = load("steam-status-sync", { settings: { onlineStatus: "away" } });
  custom.emitGateway("userSettingsProtoUpdate", settingsUpdate(settingsProto("online", true)));
  assert.deepEqual(custom.opened, ["steam://friends/status/away"]);

  const offline = load("steam-status-sync");
  offline.emitGateway("userSettingsProtoUpdate", settingsUpdate(settingsProto("offline", true)));
  assert.deepEqual(offline.opened, []);

  const offlineHidden = load("steam-status-sync", { settings: { goInvisibleIfActivityIsHidden: true } });
  offlineHidden.emitGateway("userSettingsProtoUpdate", settingsUpdate(settingsProto("offline", false)));
  assert.deepEqual(offlineHidden.opened, ["steam://friends/status/invisible"]);
  offlineHidden.opened.length = 0;
  offlineHidden.emitGateway("userSettingsProtoUpdate", settingsUpdate(settingsProto("offline", true)));
  assert.deepEqual(offlineHidden.opened, []);

  const noOpen = load("steam-status-sync", { noOpenUrl: true });
  noOpen.emitGateway("userSettingsProtoUpdate", settingsUpdate(settingsProto("online", true)));
  assert.deepEqual(noOpen.opened, []);

  const noGateway = load("steam-status-sync", { gateway: undefined });
  assert.equal(noGateway.gatewayListeners.length, 0);
  assert.ok(noGateway.logs.some(([level, line]) => level === "warn" && line.includes("USER_SETTINGS_PROTO_UPDATE")));

  const noEvent = load("steam-status-sync", { gateway: {} });
  assert.equal(noEvent.gatewayListeners.length, 0);
  assert.ok(noEvent.logs.some(([level, line]) => level === "warn" && line.includes("USER_SETTINGS_PROTO_UPDATE")));

  const hidden = load("steam-status-sync", { settings: { goInvisibleIfActivityIsHidden: true } });
  hidden.emitGateway("userSettingsProtoUpdate", settingsUpdate(settingsProto("dnd", false)));
  assert.deepEqual(hidden.opened, ["steam://friends/status/invisible"]);
  hidden.opened.length = 0;
  hidden.emitGateway("userSettingsProtoUpdate", settingsUpdate(settingsProto("online", true)));
  assert.deepEqual(hidden.opened, ["steam://friends/status/online"]);

  // Partial updates keep the other cached status field.
  const partial = load("steam-status-sync", { settings: { goInvisibleIfActivityIsHidden: true } });
  partial.emitGateway("userSettingsProtoUpdate", settingsUpdate(settingsProto("online", true), false));
  assert.deepEqual(partial.opened, ["steam://friends/status/online"]);
  partial.opened.length = 0;
  partial.emitGateway("userSettingsProtoUpdate", settingsUpdate(settingsProto("idle", undefined)));
  assert.deepEqual(partial.opened, ["steam://friends/status/away"]);
  partial.opened.length = 0;
  partial.emitGateway("userSettingsProtoUpdate", settingsUpdate(settingsProto(undefined, false)));
  assert.deepEqual(partial.opened, ["steam://friends/status/invisible"]);

  // Full update omitting showCurrentGame uses Discord's default (on) and resets status.
  partial.opened.length = 0;
  partial.emitGateway("userSettingsProtoUpdate", settingsUpdate(settingsProto(undefined, undefined), false));
  assert.deepEqual(partial.opened, []);
  partial.emitGateway("userSettingsProtoUpdate", settingsUpdate(settingsProto("online", undefined), false));
  assert.deepEqual(partial.opened, ["steam://friends/status/online"]);

  // Non-status top-level fields, other proto types and malformed bodies are ignored.
  partial.opened.length = 0;
  partial.emitGateway("userSettingsProtoUpdate", settingsUpdate(settingsProto(undefined, undefined, protoBytes(12, Buffer.from("en-US")))));
  assert.deepEqual(partial.opened, []);
  partial.emitGateway("userSettingsProtoUpdate", { settings: { type: 2, proto: settingsProto("online", true) }, partial: false });
  assert.deepEqual(partial.opened, []);
  partial.emitGateway("userSettingsProtoUpdate", { settings: { type: 1, proto: "!!!!" }, partial: false });
  assert.deepEqual(partial.opened, []);
  partial.emitGateway("userSettingsProtoUpdate", { settings: { type: 1, proto: Buffer.from([0xff, 0xff]).toString("base64") }, partial: false });
  assert.deepEqual(partial.opened, []);
  partial.emitGateway("userSettingsProtoUpdate", null);
  assert.deepEqual(partial.opened, []);

  // The status section with neither wrapper present is ignored.
  partial.emitGateway("userSettingsProtoUpdate", settingsUpdate(settingsProto(undefined, undefined, protoBytes(12, Buffer.from("en-US")))));
  assert.deepEqual(partial.opened, []);
  const emptySection = Buffer.concat([protoBytes(11, Buffer.alloc(0))]).toString("base64");
  partial.emitGateway("userSettingsProtoUpdate", settingsUpdate(emptySection));
  assert.deepEqual(partial.opened, []);

  // Fixed-width wire types are skipped and duplicate status sections use the last one.
  const fixedTop = Buffer.concat([
    Buffer.from([0x0d, 1, 2, 3, 4, 0x09, 1, 2, 3, 4, 5, 6, 7, 8]),
    Buffer.from(settingsProto("online", true), "base64"),
  ]);
  partial.emitGateway("userSettingsProtoUpdate", settingsUpdate(fixedTop.toString("base64")));
  assert.deepEqual(partial.opened, ["steam://friends/status/online"]);
  partial.opened.length = 0;
  const duplicate = Buffer.concat([
    Buffer.from(settingsProto("idle", true), "base64"),
    Buffer.from(settingsProto("invisible", true), "base64"),
  ]);
  partial.emitGateway("userSettingsProtoUpdate", settingsUpdate(duplicate.toString("base64")));
  assert.deepEqual(partial.opened, ["steam://friends/status/invisible"]);
  partial.opened.length = 0;
  const malformedWrapper = Buffer.concat([protoBytes(11, Buffer.from([0x0a, 0x02, 0xff, 0xff]))]).toString("base64");
  partial.emitGateway("userSettingsProtoUpdate", settingsUpdate(malformedWrapper));
  assert.deepEqual(partial.opened, []);
  console.log("ok steam-status-sync");
}

console.log("all MaltCord plugin tests passed");
