/*
 * Adapted from MaltCord's src/equicordplugins/writeUpperCase/index.ts for the Phoenix plugin API.
 * Copyright (c) 2023 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

const settings = phoenix.settings.define({
  blockedWords: {
    title: "Blocked words",
    description: "Strings not to capitalise (separate with a comma)",
    type: "text",
    default: "http, https, ok",
  },
});

function upperCaseSentences(content: string): string {
  // An empty list must not become [""], which would prefix-match every sentence and block all caps.
  const blockedWordsArray = (settings.blockedWords || "").split(", ").filter(Boolean);
  const sentences = content.split(/(?<=[.!?]+['")\]]*)(\s+)/);

  return sentences
    .map((element, i) => {
      if (i % 2 === 1) return element;
      if (!blockedWordsArray.some(word => element.toLowerCase().startsWith(word.toLocaleLowerCase()))) {
        return element.charAt(0).toUpperCase() + element.slice(1);
      }
      return element;
    })
    .join("");
}

phoenix.messages.onSend(text => upperCaseSentences(text));
