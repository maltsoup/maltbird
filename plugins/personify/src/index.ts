/*
 * Adapted from MaltCord's src/testcordplugins/Personify/index.tsx and TestcordAI for the Phoenix plugin API.
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";

const settings = phoenix.settings.define({
  rewriteEnabled: {
    title: "Rewrite outgoing messages",
    description: "Rewrite outgoing messages using the configured persona.",
    type: "switch",
    default: true,
  },
  prompt: {
    title: "Persona prompt",
    description: "Describe how outgoing messages should be rewritten.",
    type: "text",
    multiline: true,
    default:
      "Rewrite the message in a playful, cute voice. Preserve its meaning, language, links, mentions, emojis, and formatting. Do not answer the message or add explanations.",
  },
  provider: {
    title: "AI provider",
    description: "Provider used for rewriting. The upstream TestcordAI shared settings plugin is not ported, so each provider stores its own key here.",
    type: "select",
    options: [
      { label: "Groq (API key)", value: "groq" },
      { label: "Custom (OpenAI-compatible)", value: "custom" },
    ],
    default: "groq",
  },
  groqModel: {
    title: "Groq model",
    description: "Model used when the provider is Groq.",
    type: "text",
    default: "llama-3.1-8b-instant",
  },
  groqApiKey: {
    title: "Groq API key",
    description: "API key for Groq.",
    type: "secret",
    default: "",
  },
  customBaseUrl: {
    title: "Custom base URL",
    description: "OpenAI-compatible base URL, without /chat/completions.",
    type: "text",
    default: "",
  },
  customApiKey: {
    title: "Custom API key",
    description: "Optional API key for the custom provider.",
    type: "secret",
    default: "",
  },
  customModel: {
    title: "Custom model",
    description: "Model name sent to the custom provider.",
    type: "text",
    default: "",
  },
});

type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

function errorText(error: unknown): string {
  return error && typeof error === "object" && "message" in error
    ? String((error as { message?: unknown }).message)
    : String(error);
}

let queue: Promise<void> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task, task);
  queue = result.then(
    () => phoenix.sleep(100),
    () => phoenix.sleep(100),
  );
  return result;
}

async function groqChat(messages: ChatMessage[], temperature: number, maxTokens: number): Promise<string> {
  const key = settings.groqApiKey.trim();
  if (!key) throw new Error("Missing Groq API key. Add one in the plugin settings.");
  const model = settings.groqModel.trim() || "llama-3.1-8b-instant";

  return enqueue(async () => {
    const res = await phoenix.fetch(GROQ_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature,
        max_tokens: maxTokens,
        messages,
      }),
    });

    if (!res.ok) {
      let body = "";
      try {
        body = res.text();
      } catch {
        // keep the status alone when the body cannot be read
      }
      throw new Error(`Groq API ${res.status}: ${body.slice(0, 200)}`);
    }

    const data = res.json<{ choices?: { message?: { content?: string } }[] }>();
    return data.choices?.[0]?.message?.content?.trim() ?? "(empty response)";
  });
}

async function customChat(messages: ChatMessage[], temperature: number, maxTokens: number): Promise<string> {
  const base = settings.customBaseUrl.trim().replace(/\/+$/, "");
  const model = settings.customModel.trim();
  const key = settings.customApiKey.trim();
  if (!base) throw new Error("Missing custom provider base URL. Set it in the plugin settings.");
  if (!model) throw new Error("Missing custom provider model. Set it in the plugin settings.");

  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (key) headers.Authorization = `Bearer ${key}`;

  const res = await phoenix.fetch(`${base}/chat/completions`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model,
      temperature,
      max_tokens: maxTokens,
      messages,
    }),
  });

  let text = "";
  try {
    text = res.text();
  } catch {
    // fall through to the status check
  }
  if (!res.ok) {
    throw new Error(`Custom provider ${res.status}: ${text.slice(0, 200)}`);
  }

  try {
    const data = JSON.parse(text) as {
      choices?: { message?: { content?: string } }[];
      response?: string;
      content?: string;
      message?: string;
    };
    return (
      data.choices?.[0]?.message?.content?.trim() ??
      data.response ??
      data.content ??
      data.message ??
      text
    );
  } catch {
    return text || "(empty response)";
  }
}

async function chat(messages: ChatMessage[], temperature: number, maxTokens: number): Promise<string> {
  if (settings.provider === "groq") return groqChat(messages, temperature, maxTokens);
  if (settings.provider === "custom") return customChat(messages, temperature, maxTokens);
  throw new Error(`Unknown AI provider: ${settings.provider}`);
}

const offRequest = phoenix.discord.onRequest({ method: "POST", pathPrefix: "/channels/" }, async req => {
  const path = req.path.split("?")[0];
  if (!/^\/channels\/[^/]+\/messages\/?$/.test(path)) return;

  const body = req.json<Record<string, unknown>>();
  if (!body || typeof body.content !== "string") return;
  const original = body.content;

  if (!settings.rewriteEnabled || !original.trim() || original.startsWith("/") || original.includes("```")) {
    return;
  }

  try {
    const rewritten = (
      await chat(
        [
          { role: "system", content: settings.prompt },
          { role: "user", content: original },
        ],
        0.7,
        512,
      )
    ).trim();

    if (rewritten && rewritten.length <= 1900 && rewritten.length <= original.length * 3) {
      return { body: { ...body, content: rewritten } };
    }
  } catch (error) {
    phoenix.log.error(`[personify] Failed to rewrite message: ${errorText(error)}`);
  }
});

phoenix.onUnload(() => {
  offRequest();
});
