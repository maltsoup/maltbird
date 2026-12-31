/*
 * Adapted from MaltCord's src/equicordplugins/googleThat/index.tsx for the Phoenix plugin API.
 * Copyright (c) 2024 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

const searchEngines: Record<string, string> = {
  Google: "https://www.google.com/search?q=",
  Bing: "https://www.bing.com/search?q=",
  Yahoo: "https://search.yahoo.com/search?p=",
  DuckDuckGo: "https://duckduckgo.com/?q=",
  Baidu: "https://www.baidu.com/s?wd=",
  Yandex: "https://yandex.com/search/?text=",
  Ecosia: "https://www.ecosia.org/search?q=",
  Ask: "https://www.ask.com/web?q=",
  AOL: "https://search.aol.com/aol/search?q=",
  LetMeGoogleThatForYou: "https://letmegooglethat.com/?q=",
};

const settings = phoenix.settings.define({
  hyperlink: {
    title: "Hyperlink query",
    description: "If the sent link should hyperlink with the query as the label",
    type: "switch",
    default: false,
  },
  embed: {
    title: "Render embed",
    description: "If the sent link should render an embed",
    type: "switch",
    default: true,
  },
  defaultEngine: {
    title: "Search engine",
    description: "The search engine to use",
    type: "select",
    options: Object.keys(searchEngines).map(key => ({ label: key, value: key })),
    default: "Google",
  },
  customEngineURL: {
    title: "Custom engine URL",
    description: "The URL of the engine you wish to use, including its query prefix",
    type: "text",
    default: "",
  },
});

function getMessage(input: string): string {
  let queryURL = (searchEngines[settings.defaultEngine] ?? searchEngines.Google) + encodeURIComponent(input);

  if (settings.customEngineURL) {
    queryURL = settings.customEngineURL + encodeURIComponent(input);
  }

  if (settings.hyperlink && !settings.embed) {
    return `[${input}](<${queryURL}>)`;
  }
  if (settings.hyperlink) {
    return `[${input}](${queryURL})`;
  }
  if (!settings.embed) {
    return `<${queryURL}>`;
  }
  return queryURL;
}

phoenix.commands.register({
  name: "googlethat",
  description: "send a search engine link",
  options: [
    {
      name: "input",
      description: "The search query",
      type: "text",
      required: true,
    },
  ],
  execute(args, ctx) {
    const value = ctx.options?.input;
    return getMessage(typeof value === "string" ? value : args);
  },
});
