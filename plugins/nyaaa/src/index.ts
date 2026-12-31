/*
 * Adapted from MaltCord's src/testcordplugins/nyaaa/index.tsx for the Phoenix plugin API.
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

let headerButton: any = null;

function updateHeaderButton(): void {
  if (!headerButton) return;
  headerButton.update({ label: settings.nyaaMode ? "Nyaaa mode: On" : "Nyaaa mode: Off" });
}

const settings = phoenix.settings.define({
  nyaaMode: {
    title: "Nyaa mode",
    description: "Nyaa mode. The topbar button toggles this",
    type: "switch",
    default: true,
    onChange() {
      updateHeaderButton();
    },
  },
  edits: {
    title: "Nyaaify edits",
    description: "Also nyaaify edited messages",
    type: "switch",
    default: true,
  },
  faces: {
    title: "Faces",
    description: "Sprinkle cute faces into messages",
    type: "switch",
    default: true,
  },
  tildes: {
    title: "Tildes",
    description: "End messages with a cute wave like nyes~",
    type: "switch",
    default: true,
  },
  stutter: {
    title: "Stutter",
    description: "Sometimes stutter the first word for extra nerves",
    type: "switch",
    default: false,
  },
});

const HONORIFICS = ["chan", "kun", "sama", "senpai", "san", "tan", "chin"];
const CUTE_NAMES = [
  "Yuki", "Mochi", "Hana", "Sakura", "Kiki", "Mimi", "Momo", "Chibi", "Suki", "Rin", "Yuna", "Koko",
  "Pocky", "Neko", "Aiko", "Hoshi",
];
const FACES = [
  "(>~<)",
  "(>\u03c9<)",
  "(\u2267\u25e1\u2266)",
  "(\u02f6\u1d54\u1d55\u1d54\u02f6)",
  "\u0aee\u208d \u02f6\u2022\u2919\u2022\u02f6 \u208e\u10d0",
  "(=^\uFF65\u03c9\uFF65^=)",
  "(,,\u0e05\u03c9\u0e05,,)",
  "( \u2022\u0300 \u03c9 \u2022\u0301 )",
  "(\u2044 \u2044>\u2044 \u25bd \u2044<\u2044 \u2044)",
  "(,,>\uFE4F<,,)",
  "UwU",
  "OwO",
  "nya~",
  "(\u1d54\u1d25\u1d54)",
];

const WORDS: Record<string, string> = {
  hello: "hewwo",
  hi: "hii",
  hey: "heyy",
  yes: "nyes",
  yeah: "nyeah",
  yep: "nyep",
  yup: "nyup",
  no: "nyoo",
  nope: "nyope",
  nah: "nyah",
  you: "nyu",
  your: "nyur",
  yours: "nyurs",
  "you're": "nyure",
  youre: "nyure",
  love: "wuv",
  loves: "wuvs",
  loved: "wuvved",
  like: "wike",
  likes: "wikes",
  liked: "wiked",
  cute: "kawaii",
  cat: "neko",
  cats: "nekos",
  dog: "doggo",
  dogs: "doggos",
  friend: "fwiend",
  friends: "fwiends",
  small: "smol",
  watch: "nyatch",
  watching: "nyatchin",
  watched: "nyatched",
  watches: "nyatches",
  eat: "nom",
  food: "nummies",
  play: "pway",
  playing: "pwayin",
  please: "pwease",
  sorry: "sowwy",
  thanks: "thankies",
  thank: "fank",
  what: "wat",
  this: "dis",
  that: "dat",
  the: "da",
  they: "dey",
  them: "dem",
  their: "deir",
  with: "wif",
  without: "wifout",
  for: "fur",
  have: "hab",
  my: "mya",
  me: "mew",
  good: "gud",
  morning: "mornin",
  night: "nyight",
  stop: "stawp",
  stupid: "baka",
  idiot: "baka",
  really: "weally",
  little: "wittle",
  ok: "oki",
  okay: "oki",
  bye: "baii",
  lol: "hehe",
};

const NAME_COMMAND = /^!name\b/i;
const NAME_SHORTHAND = /^!(\S+)$/;

const PROTECT = /(```[\s\S]*?```|`[^`\n]*`|https?:\/\/\S+|<[@#][^<>\s]*>|<a?:\w+:\d+>|<t:\d+[^<>]*>|:\w+:)/g;
const PROTECTED = /^(?:```[\s\S]*```|`[^`]*`|https?:\/\/\S+|<[@#][^<>\s]*>|<a?:\w+:\d+>|<t:\d+[^<>]*>|:\w+:)$/;
const WORD = /^[A-Za-z]+(?:'[A-Za-z]+)?$/;
const WORD_SPLIT = /(![A-Za-z0-9_]+~?|\b[A-Za-z]+(?:'[A-Za-z]+)?\b)/g;

function preserveCase(original: string, replacement: string): string {
  if (original.length > 1 && original === original.toUpperCase()) return replacement.toUpperCase();
  const first = original[0];
  if (first && first !== first.toLowerCase() && first === first.toUpperCase()) {
    return replacement[0].toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

function phonetic(word: string): string {
  return word
    .replace(/th/g, "d")
    .replace(/[rl]/g, "w")
    .replace(/ove/g, "uv")
    .replace(/n([aeiou])/g, "ny$1")
    .replace(/ing$/, "in");
}

function nyaaifyWord(token: string): string {
  if (!WORD.test(token)) return token;
  const lower = token.toLowerCase();
  const mapped = WORDS[lower];
  if (mapped) return preserveCase(token, mapped);
  return preserveCase(token, phonetic(lower));
}

function nyaaifyCore(text: string, stutter: boolean): string {
  let stutterRolled = !stutter;
  return text
    .split(PROTECT)
    .map(part => {
      if (part === "" || PROTECTED.test(part)) return part;
      return part
        .split(WORD_SPLIT)
        .map((token, idx, arr) => {
          if (token.startsWith("!")) {
            let prev = "";
            for (let j = idx - 1; j >= 0; j--) {
              if (arr[j] !== "") {
                prev = arr[j];
                break;
              }
            }
            if (!/(^|\s)$/.test(prev)) return token;
            stutterRolled = true;
            const base = token.slice(1).replace(/~$/, "");
            return `${base}-${HONORIFICS[Math.floor(Math.random() * HONORIFICS.length)]}~`;
          }
          if (!WORD.test(token)) return token;
          const out = nyaaifyWord(token);
          if (!stutterRolled) {
            stutterRolled = true;
            if (out.length >= 4 && /^[A-Za-z]/.test(out) && Math.random() < 0.15) {
              return `${out[0]}-${out}`;
            }
          }
          return out;
        })
        .join("");
    })
    .join("");
}

function pickFace(): string {
  return FACES[Math.floor(Math.random() * FACES.length)];
}

function makeName(content: string): string | null {
  let base: string | undefined;
  const command = content.match(NAME_COMMAND);
  if (command) {
    base = content.slice(command[0].length).trim().split(/\s+/)[0];
  } else {
    const shorthand = content.match(NAME_SHORTHAND);
    if (!shorthand) return null;
    base = shorthand[1];
  }
  const name = base || CUTE_NAMES[Math.floor(Math.random() * CUTE_NAMES.length)];
  const honorific = HONORIFICS[Math.floor(Math.random() * HONORIFICS.length)];
  const face = settings.faces ? ` ${pickFace()}` : "";
  return `${name}-${honorific}~${face}`;
}

function finishNyaa(text: string, faces: boolean, tildes: boolean): string {
  let out = text;
  if (tildes && /[^\s~]$/.test(out)) {
    const punct = out.match(/([!?.…]+)$/);
    if (punct && punct.index !== undefined) out = `${out.slice(0, punct.index)}~${punct[1]}`;
    else out += "~";
  }
  if (faces) {
    const endFace = pickFace();
    const sentence = out.match(/[!?.…]["')\]]? +/);
    if (sentence && sentence.index !== undefined && Math.random() < 0.4) {
      const at = sentence.index + sentence[0].trimEnd().length;
      out = `${out.slice(0, at)} ${pickFace()}${out.slice(at)}`;
    }
    if (out.length + endFace.length + 1 <= 2000) out += ` ${endFace}`;
  }
  return out;
}

function nyaaify(
  input: string,
  opts: { faces: boolean; tildes: boolean; stutter: boolean }
): string {
  if (!input.trim()) return input;
  const core = nyaaifyCore(input, opts.stutter);
  const finished = finishNyaa(core, opts.faces, opts.tildes);
  if (finished.length > 2000) {
    const withoutFaces = finishNyaa(core, false, opts.tildes);
    if (withoutFaces.length <= 2000) return withoutFaces;
    return core.slice(0, 2000);
  }
  return finished;
}

function transformOutgoing(content: string): string {
  if (content.startsWith("\\") && content.length > 1) return content.slice(1);
  if (content.startsWith("/")) return content;
  return nyaaify(content, {
    faces: settings.faces,
    tildes: settings.tildes,
    stutter: settings.stutter,
  });
}

function onSendTransform(content: string): string {
  if (typeof content !== "string" || !content.trim()) return content;
  const named = makeName(content);
  if (named) return named;
  if (!settings.nyaaMode) return content;
  return transformOutgoing(content);
}

function onEditContent(content: string): string {
  if (typeof content !== "string" || !content.trim()) return content;
  const named = makeName(content);
  if (named) return named;
  if (!settings.nyaaMode || !settings.edits) return content;
  return transformOutgoing(content);
}

headerButton = phoenix.ui.addHeaderButton({
  icon: "res://ic_mana_panel_open",
  label: settings.nyaaMode ? "Nyaaa mode: On" : "Nyaaa mode: Off",
  onPress() {
    settings.nyaaMode = !settings.nyaaMode;
    updateHeaderButton();
  },
});

const offSend = phoenix.messages.onSend(onSendTransform);

const offRequest = phoenix.discord.onRequest({ method: "PATCH", pathIncludes: "/messages/" }, req => {
  const path = req.path.split("?")[0];
  if (!/^\/channels\/[^/]+\/messages\/[^/]+\/?$/.test(path)) return;
  const body = req.json<Record<string, unknown>>();
  if (!body || typeof body.content !== "string") return;
  const content = onEditContent(body.content);
  if (content === body.content) return;
  return { body: { ...body, content } };
});

phoenix.commands.register({
  name: "nyaaa",
  description: "Nyaaify some text into cute uwu nya speak.",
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
    const input = typeof value === "string" ? value : args;
    return nyaaify(input || "", {
      faces: settings.faces,
      tildes: settings.tildes,
      stutter: settings.stutter,
    });
  },
});

phoenix.onUnload(() => {
  offSend();
  offRequest();
  if (headerButton) headerButton();
});
