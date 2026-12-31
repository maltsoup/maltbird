/*
 * Adapted from MaltCord's src/equicordplugins/polishWording/index.ts for the Phoenix plugin API.
 * Copyright (c) 2024 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

const settings = phoenix.settings.define({
  quickDisable: {
    title: "Quick disable",
    description: "Quick disable. Turns off message modifying without requiring a client reload.",
    type: "switch",
    default: false,
  },
  blockedWords: {
    title: "Blocked words",
    description: "Words that will not be capitalized (comma separated).",
    type: "text",
    default: "",
  },
  fixApostrophes: {
    title: "Fix apostrophes",
    description: "Ensure contractions contain apostrophes.",
    type: "switch",
    default: true,
  },
  expandContractions: {
    title: "Expand contractions",
    description: "Expand contractions.",
    type: "switch",
    default: false,
  },
  fixCapitalization: {
    title: "Fix capitalization",
    description: "Capitalize sentences.",
    type: "switch",
    default: false,
  },
  fixPunctuation: {
    title: "Fix punctuation",
    description: "Punctate sentences.",
    type: "switch",
    default: false,
  },
  fixPunctuationFrequency: {
    title: "Punctuation frequency",
    description: "Percent period frequency (this majorly annoys some people).",
    type: "slider",
    min: 0,
    max: 100,
    step: 1,
    default: 100,
  },
});

const contractionsMap: Record<string, string> = {
  "wasn't": "was not",
  "can't": "cannot",
  "don't": "do not",
  "won't": "will not",
  "isn't": "is not",
  "aren't": "are not",
  "haven't": "have not",
  "hasn't": "has not",
  "hadn't": "had not",
  "doesn't": "does not",
  "didn't": "did not",
  "shouldn't": "should not",
  "wouldn't": "would not",
  "couldn't": "could not",
  "that's": "that is",
  "what's": "what is",
  "there's": "there is",
  "how's": "how is",
  "where's": "where is",
  "when's": "when is",
  "who's": "who is",
  "why's": "why is",
  "you'll": "you will",
  "i'll": "I will",
  "they'll": "they will",
  "it'll": "it will",
  "i'm": "I am",
  "you're": "you are",
  "they're": "they are",
  "he's": "he is",
  "she's": "she is",
  "i've": "I have",
  "you've": "you have",
  "we've": "we have",
  "they've": "they have",
  "you'd": "you would",
  "he'd": "he would",
  "she'd": "she would",
  "it'd": "it would",
  "we'd": "we would",
  "they'd": "they would",
  "y'all": "you all",
  "here's": "here is",
};

const missingApostropheMap: Record<string, string> = {};
for (const contraction in contractionsMap) {
  missingApostropheMap[removeApostrophes(contraction.toLowerCase())] = contraction;
}

function removeApostrophes(str: string): string {
  return str.replace(/'/g, "");
}

function getCapData(str: string): boolean[] {
  const booleanArray: boolean[] = [];
  for (const char of str) {
    if (char.match(/[a-zA-Z]/)) booleanArray.push(char === char.toUpperCase());
  }
  return booleanArray;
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
    const isUppercase = data[dataIndex];
    resultString += isUppercase ? char.toUpperCase() : char.toLowerCase();
    // Increment unless the data is shorter than the string, in which case the last case repeats.
    if (dataIndex < data.length - 1) dataIndex++;
  }
  return resultString;
}

function ensureApostrophe(textInput: string): string {
  const potentialContractions = Object.keys(missingApostropheMap);
  if (potentialContractions.length === 0) return textInput;

  const findMissingRegex = new RegExp(`\\b(${potentialContractions.join("|")})\\b`, "gi");
  return textInput.replace(findMissingRegex, match => {
    const lowerCaseMatch = match.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(missingApostropheMap, lowerCaseMatch)) {
      return restoreCap(missingApostropheMap[lowerCaseMatch], getCapData(match));
    }
    return match;
  });
}

function expandContractions(textInput: string): string {
  const contractionRegex = new RegExp(`\\b(${Object.keys(contractionsMap).join("|")})\\b`, "gi");
  return textInput.replace(contractionRegex, match => {
    const lowerCaseMatch = match.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(contractionsMap, lowerCaseMatch)) {
      return restoreCap(contractionsMap[lowerCaseMatch], getCapData(match));
    }
    return match;
  });
}

function capitalize(textInput: string): string {
  const sentenceSplitRegex = /((?<!\w\.\w.)(?<!\b[A-Z][a-z]\.)(?<![A-Z]\.)(?<!\.)(?<=[.?!])\s+|\n+)/;
  const parts = textInput.split(sentenceSplitRegex);
  const filteredParts = parts.filter(part => part !== undefined && part !== null);

  const blockedWordsArray = (settings.blockedWords || "")
    .split(/,\s?/)
    .filter(bw => bw)
    .map(bw => bw.toLowerCase());

  let result = "";
  for (let i = 0; i < filteredParts.length; i++) {
    const element = filteredParts[i];
    const isSentence = !sentenceSplitRegex.test(element);

    if (isSentence) {
      if (!element) continue;
      if (element.trim() === "") {
        result += element;
        continue;
      }

      const firstWordMatch = element.match(/^\s*([\w'-]+)/);
      const firstWord = firstWordMatch ? firstWordMatch[1].toLowerCase() : "";
      const isBlocked = firstWord ? blockedWordsArray.includes(firstWord) : false;

      if (!isBlocked && !element.startsWith("http")) {
        result += element.replace(/^(\s*)(\S)/, (_match, leadingSpace, firstChar) => {
          return leadingSpace + firstChar.toUpperCase();
        });
      } else {
        result += element;
      }
    } else if (element) {
      result += element;
    }
  }

  return result.replace(/\bi\b(?!\s+is\b)(?=['\s]|$)/g, "I");
}

function addPeriods(textInput: string): string {
  if (!textInput) return "";
  const lines = textInput.split("\n");
  const processedLines: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const strippedLine = lines[i].trimEnd();
    const urlRegex = /https?:\/\/\S+$|www\.\S+$/;

    if (!strippedLine) {
      if (i < lines.length - 1) processedLines.push("");
      continue;
    }

    const lastChar = strippedLine.slice(-1);
    if (/[A-Za-z0-9]/.test(lastChar) && !urlRegex.test(strippedLine)) {
      processedLines.push(strippedLine + ".");
    } else {
      processedLines.push(strippedLine);
    }
  }

  return processedLines.join("\n");
}

function textProcessing(input: string): string {
  if (settings.quickDisable) return input;

  let text = input;
  const codeBlockRegex = /```[\s\S]*?```|`[\s\S]*?`/g;
  const codeBlocks: string[] = [];
  text = text.replace(codeBlockRegex, match => {
    codeBlocks.push(match);
    return `__CODE_BLOCK_${codeBlocks.length - 1}__`;
  });

  if (settings.fixApostrophes || settings.expandContractions) text = ensureApostrophe(text);
  if (settings.fixCapitalization) text = capitalize(text);
  if (settings.fixPunctuation && Math.random() * 100 < settings.fixPunctuationFrequency) {
    text = addPeriods(text);
  }
  if (settings.expandContractions) text = expandContractions(text);

  return text.replace(/__CODE_BLOCK_(\d+)__/g, (_, index) => codeBlocks[parseInt(index, 10)]);
}

phoenix.messages.onSend(text => textProcessing(text));
