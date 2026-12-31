/*
 * Adapted from MaltCord's src/testcordplugins/chatGPT/index.ts for the Phoenix plugin API.
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

const settings = phoenix.settings.define({
  apiKey: {
    title: "API key",
    description: "Your OpenAI API key (obtained from https://platform.openai.com/api-keys)",
    type: "secret",
    default: "",
  },
  model: {
    title: "Model",
    description: "ChatGPT model to use",
    type: "select",
    default: "gpt-4o-mini",
    options: [
      { label: "GPT-4o (2024-08-06) - Recommended", value: "gpt-4o-2024-08-06" },
      { label: "GPT-4o Mini (2024-07-18) - Fast & Economical", value: "gpt-4o-mini-2024-07-18" },
      { label: "GPT-4o Mini", value: "gpt-4o-mini" },
      { label: "GPT-4o", value: "gpt-4o" },
      { label: "GPT-4 Turbo (2024-04-09)", value: "gpt-4-turbo-2024-04-09" },
      { label: "GPT-4 Turbo", value: "gpt-4-turbo-preview" },
      { label: "GPT-4 (0613)", value: "gpt-4-0613" },
      { label: "GPT-4", value: "gpt-4" },
      { label: "GPT-3.5 Turbo (0125)", value: "gpt-3.5-turbo-0125" },
      { label: "GPT-3.5 Turbo", value: "gpt-3.5-turbo" },
    ],
  },
  maxTokens: {
    title: "Maximum tokens",
    description: "Maximum number of tokens in the response",
    type: "slider",
    min: 50,
    max: 4000,
    step: 1,
    default: 500,
  },
  temperature: {
    title: "Temperature",
    description: "Response creativity (0 = very precise, 1 = very creative)",
    type: "slider",
    min: 0,
    max: 1,
    step: 0.01,
    default: 0.7,
  },
  systemPrompt: {
    title: "System prompt",
    description: "System prompt to customize ChatGPT's behavior",
    type: "text",
    multiline: true,
    default: "You are a helpful and friendly assistant. Respond concisely and clearly.",
  },
  enableNotifications: {
    title: "Enable notifications",
    description: "Show notifications for errors and successes",
    type: "switch",
    default: true,
  },
});

let isInitialized = false;
let isProcessing = false;

function notify(title: string, body: string, isError = false): void {
  if (!settings.enableNotifications) return;
  phoenix.ui.notify({
    title: isError ? `❌ ${title}` : `✅ ${title}`,
    body,
  });
}

function validateApiKey(apiKey: unknown): boolean {
  return !!(
    typeof apiKey === "string" &&
    (apiKey.startsWith("sk-") || apiKey.startsWith("sk-proj-")) &&
    apiKey.length > 20
  );
}

async function callChatGPT(prompt: string): Promise<string> {
  const apiKey = String(settings.apiKey || "").trim();
  if (!validateApiKey(apiKey)) {
    throw new Error("Invalid API key. Please configure a valid API key in the plugin settings.");
  }

  const requestBody = {
    model: settings.model,
    messages: [
      { role: "system", content: settings.systemPrompt },
      { role: "user", content: prompt },
    ],
    max_tokens: Math.round(Number(settings.maxTokens)),
    temperature: Math.round(Number(settings.temperature) * 100) / 100,
  };

  const response = await phoenix.fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(requestBody),
  });

  if (!response.ok) {
    let errorData: { error?: { message?: string } } = {};
    try {
      errorData = response.json<{ error?: { message?: string } }>();
    } catch {
      // keep the fallback message
    }
    let errorMessage = `API Error (${response.status})`;
    if (errorData?.error?.message) {
      errorMessage += `: ${errorData.error.message}`;
    } else if (response.status === 401) {
      errorMessage += ": Invalid or expired API key";
    } else if (response.status === 429) {
      errorMessage += ": Rate limit reached, please try again later";
    }
    throw new Error(errorMessage);
  }

  const data = response.json<{
    choices?: { message?: { content?: string } }[];
  }>();
  if (!data.choices || !data.choices[0] || !data.choices[0].message) {
    throw new Error("Unexpected response from OpenAI API");
  }
  return (data.choices[0].message.content || "").trim();
}

phoenix.commands.register({
  name: "chatgpt",
  description: "Ask ChatGPT a question",
  options: [
    {
      name: "question",
      description: "Your question for ChatGPT",
      type: "text",
      required: true,
    },
  ],
  async execute(args, ctx) {
    // Only the invocation that started the request may clear the busy flag. Without this,
    // a second /chatgpt while one is running returns early and its finally clears the flag.
    let ownsProcessing = false;
    try {
      const value = ctx.options?.question;
      const question = typeof value === "string" ? value : args;

      if (!question) {
        ctx.reply("❌ No question provided!");
        return;
      }

      if (isProcessing) {
        ctx.reply("⏳ A ChatGPT request is already in progress. Please wait...");
        return;
      }

      if (!validateApiKey(String(settings.apiKey || "").trim())) {
        ctx.reply("❌ API key not configured or invalid. Configure your key in the ChatGPT plugin settings.");
        return;
      }

      isProcessing = true;
      ownsProcessing = true;
      const response = await callChatGPT(question);
      notify("ChatGPT", "Response generated successfully");
      ctx.reply(`🤖 **ChatGPT** (${settings.model}):\n\n${response}`);
    } catch (error) {
      phoenix.log.error(`chatgpt: ${String(error)}`);
      const errorMessage =
        error instanceof Error ? error.message : "An error occurred while communicating with ChatGPT.";
      notify("ChatGPT Error", errorMessage, true);
      ctx.reply(`❌ **ChatGPT Error**: ${errorMessage}`);
    } finally {
      if (ownsProcessing) isProcessing = false;
    }
  },
});

phoenix.commands.register({
  name: "chatgpt-info",
  description: "Display information about ChatGPT configuration",
  async execute(_args, ctx) {
    const hasValidKey = validateApiKey(String(settings.apiKey || "").trim());
    const keyStatus = hasValidKey ? "✅ Configured" : "❌ Not configured or invalid";
    ctx.reply(
      "🤖 **ChatGPT Configuration**\n\n" +
        `**API Key**: ${keyStatus}\n` +
        `**Model**: ${settings.model}\n` +
        `**Max Tokens**: ${settings.maxTokens}\n` +
        `**Temperature**: ${settings.temperature}\n` +
        `**Status**: ${isProcessing ? "⏳ Processing" : "🟢 Ready"}\n\n` +
        `${!hasValidKey ? "⚠️ Configure your API key in the plugin settings." : ""}`
    );
  },
});

function initialize(): void {
  if (isInitialized) return;
  if (validateApiKey(String(settings.apiKey || "").trim())) {
    notify("ChatGPT Plugin", "Plugin enabled successfully!");
  } else {
    notify("ChatGPT Plugin", "API key not configured. Configure your key in the plugin settings.", true);
  }
  isInitialized = true;
}

phoenix.onUnload(() => {
  isInitialized = false;
  isProcessing = false;
  notify("ChatGPT Plugin", "Plugin disabled");
});

initialize();
