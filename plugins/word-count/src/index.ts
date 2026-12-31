/*
 * Adapted from MaltCord's src/testcordplugins/wordCount/index.tsx for the Phoenix plugin API.
 * Copyright (c) 2024 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

const UNICODE_WS = /\s/;

function isWhitespaceCode(code: number, ch: string): boolean {
  if (code <= 32) {
    return code === 32 || (code >= 9 && code <= 13);
  }
  return code >= 128 && UNICODE_WS.test(ch);
}

function countWords(text: string | undefined, stopAfter?: number): number {
  if (!text) return 0;
  let count = 0;
  let inWord = false;
  for (let i = 0; i < text.length; i++) {
    const ws = isWhitespaceCode(text.charCodeAt(i), text[i]);
    if (ws) {
      inWord = false;
    } else if (!inWord) {
      inWord = true;
      count++;
      if (stopAfter !== undefined && count > stopAfter) return count;
    }
  }
  return count;
}

phoenix.ui.addMessageAccessory({
  placement: "content",
  priority: 2,
  render(ctx) {
    const content = ctx.message?.content;
    if (!content || countWords(content, 5) <= 5) return null;
    return `${countWords(content)} words, ${content.length} characters`;
  },
});
