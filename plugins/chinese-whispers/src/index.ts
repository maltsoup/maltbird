/*
 * Adapted from MaltCord's src/testcordplugins/ChineseWhispers/index.ts for the Phoenix plugin API.
 * Copyright (c) 2024 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

const languages: string[] = [
  "en", "af", "sq", "am", "ar", "hy", "az", "eu", "be", "bn", "bs", "bg", "ca", "ceb", "ny", "zh",
  "co", "hr", "cs", "da", "nl", "eo", "et", "tl", "fi", "fr", "fy", "gl", "ka", "de", "el", "gu",
  "ht", "ha", "haw", "iw", "hi", "hmn", "hu", "is", "ig", "id", "ga", "it", "ja", "jv", "kn", "kk",
  "km", "rw", "ko", "ku", "ky", "lo", "la", "lv", "lt", "lb", "mk", "mg", "ms", "ml", "mt", "mi",
  "mr", "mn", "my", "ne", "no", "or", "ps", "fa", "pl", "pt", "pa", "ro", "ru", "sm", "gd", "sr",
  "st", "sn", "sd", "si", "sk", "sl", "so", "es", "su", "sw", "sv", "tg", "ta", "tt", "te", "th",
  "tr", "tk", "uk", "ur", "ug", "uz", "vi", "cy", "xh", "yi", "yo", "zu",
];

const settings = phoenix.settings.define({
  intensity: {
    title: "Intensity",
    description: "How many languages the message is translated between. More for more distortion, less for minor changes",
    type: "slider",
    min: 1,
    max: languages.length,
    step: 1,
    default: languages.length,
  },
  shuffle: {
    title: "Shuffle languages",
    description: "Whether the language order is shuffled for every message. Better variety, but messages are not reproducible",
    type: "switch",
    default: true,
  },
});

function shuffleCopy<T>(items: T[]): T[] {
  return items
    .map(value => ({ value, sort: Math.random() }))
    .sort((a, b) => a.sort - b.sort)
    .map(({ value }) => value);
}

async function translateText(sourceLang: string, targetLang: string, text: string): Promise<string> {
  const url =
    `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sourceLang}` +
    `&tl=${targetLang}&dt=t&dj=1&q=${encodeURIComponent(text)}`;
  const response = await phoenix.fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to translate from ${sourceLang} to ${targetLang}: ${response.status}`);
  }

  const data = response.json<{ sentences?: { trans?: string }[] }>();
  const sentences = data?.sentences ?? [];
  return sentences
    .map(s => s?.trans)
    .filter(Boolean)
    .join("");
}

async function comedicChineseWhispers(inputText: string, selected: string[]): Promise<string> {
  let currentText = inputText;
  // Upstream shuffles the global language list after the caller has already sliced it for the
  // current message. Shuffle the selected chain here so the setting affects the message being sent.
  const chain = (settings.shuffle ? shuffleCopy(selected) : selected).concat("en");

  for (let i = 0; i < chain.length; i++) {
    const sourceLang = i === 0 ? "auto" : chain[i - 1];
    const targetLang = chain[i];
    currentText = await translateText(sourceLang, targetLang, currentText);
  }

  return currentText;
}

const offRequest = phoenix.discord.onRequest({ method: "POST", pathIncludes: "/messages" }, async req => {
  const path = req.path.split("?")[0];
  if (!/^\/channels\/[^/]+\/messages\/?$/.test(path)) return;
  const body = req.json<Record<string, unknown>>();
  if (!body || typeof body.content !== "string" || !body.content) return;

  try {
    const rewritten = await comedicChineseWhispers(body.content, languages.slice(0, settings.intensity));
    if (rewritten === body.content) return;
    return { body: { ...body, content: rewritten } };
  } catch (error) {
    const message =
      error && typeof error === "object" && "message" in error
        ? String((error as { message?: unknown }).message)
        : String(error);
    phoenix.log.warn(`chinese-whispers: ${message}`);
    return;
  }
});

phoenix.onUnload(() => {
  offRequest();
});
