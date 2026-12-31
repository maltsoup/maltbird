/*
 * Adapted from MaltCord's src/testcordplugins/grammar/index.ts for the Phoenix plugin API.
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

const settings = phoenix.settings.define({
  blockedWords: {
    title: "Blocked words",
    description: "Words that will not be capitalised",
    type: "text",
    default: "",
  },
});

function getCapData(str: string): boolean[] {
  const booleanArray: boolean[] = [];
  for (const char of str) booleanArray.push(char === char.toUpperCase());
  return booleanArray;
}

function removeApostrophes(str: string): string {
  return str.replace(/'/g, "");
}

function restoreCap(str: string, data: boolean[]): string {
  let resultString = "";
  let dataIndex = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str[i];
    if (!char.match(/[a-zA-Z]/)) {
      resultString += char;
      continue;
    }
    const isUppercase = data[dataIndex++];
    resultString += isUppercase ? char.toUpperCase() : char.toLowerCase();
  }
  return resultString;
}

function cap(textInput: string): string {
  const sentences = textInput.split(/(?<=\w\.)\s/);
  // An empty list must not become [""], which would prefix-match every sentence and block all caps.
  const blockedWordsArray = (settings.blockedWords || "").split(", ").filter(Boolean);

  return sentences
    .map(element => {
      if (!blockedWordsArray.some(word => element.toLowerCase().startsWith(word.toLowerCase()))) {
        return element.charAt(0).toUpperCase() + element.slice(1);
      }
      return element;
    })
    .join(" ");
}

function apostrophe(textInput: string): string {
  const corrected =
    "wasn't, can't, don't, won't, isn't, aren't, haven't, hasn't, hadn't, doesn't, didn't, shouldn't, wouldn't, couldn't, i'm, you're, he's, she's, it's, they're, that's, who's, what's, there's, here's, how's, where's, when's, why's, let's, you'll, I'll, they'll, it'll, I've, you've, we've, they've, you'd, he'd, she'd, it'd, we'd, they'd, y'all".toLowerCase();
  const words = corrected.split(", ");
  const contractionMap = new Map<string, string>();
  for (const word of words) contractionMap.set(removeApostrophes(word), word);
  const wordsInputted = textInput.split(" ");

  for (let i = 0; i < wordsInputted.length; i++) {
    const match = contractionMap.get(wordsInputted[i].toLowerCase());
    if (match) wordsInputted[i] = restoreCap(match, getCapData(wordsInputted[i]));
  }
  return wordsInputted.join(" ");
}

function textProcessing(input: string): string {
  return apostrophe(cap(input));
}

phoenix.messages.onSend(text => textProcessing(text));
