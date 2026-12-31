/*
 * Adapted from MaltCord's src/testcordplugins/tsunderetalk/index.tsx and TestcordAI for the Phoenix plugin API.
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";

const settings = phoenix.settings.define({
  rewriteEnabled: {
    title: "Rewrite outgoing messages",
    description: "Rewrite outgoing messages in a cute tsundere style.",
    type: "switch",
    default: true,
  },
  intensity: {
    title: "Intensity",
    description: "How tsundere the rewrite should be.",
    type: "select",
    options: [
      { label: "Soft", value: "soft" },
      { label: "Normal", value: "normal" },
      { label: "Extra", value: "extra" },
    ],
    default: "soft",
  },
  appendTilde: {
    title: "Append tilde",
    description: "Add a tilde when it fits the message.",
    type: "switch",
    default: true,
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

const INTENSITY_PROMPTS: Record<string, string> = {
  soft: "Keep it lightly tsundere, warm, and natural.",
  normal: "Make it clearly tsundere with cute denial, mild teasing, and a caring undertone.",
  extra: "Make it very tsundere with dramatic denial, teasing, and cute flustered wording while staying friendly.",
};

function errorText(error: unknown): string {
  return error && typeof error === "object" && "message" in error
    ? String((error as { message?: unknown }).message)
    : String(error);
}

function cleanResponse(text: string): string {
  return text
    .trim()
    .replace(/^```(?:\w+)?\s*/, "")
    .replace(/```$/, "")
    .replace(/^"(.+)"$/, "$1")
    .trim();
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

async function rewriteMessage(systemPrompt: string, text: string): Promise<string> {
  const messages: ChatMessage[] = [
    { role: "system", content: systemPrompt },
    { role: "user", content: text },
  ];

  if (settings.provider === "groq") return groqChat(messages, 0.85, 300);
  if (settings.provider === "custom") return customChat(messages, 0.85, 300);
  throw new Error(`Unknown AI provider: ${settings.provider}`);
}

async function tsunderify(text: string): Promise<string> {
  const prompt = INTENSITY_PROMPTS[settings.intensity] ?? INTENSITY_PROMPTS.soft;
  const tilde = settings.appendTilde
    ? "Use a trailing ~ sometimes when it sounds natural."
    : "Do not add trailing tildes.";

  try {
    const rewritten = cleanResponse(
      await rewriteMessage(
        `Rewrite Discord messages into a cute tsundere voice. Preserve the user's meaning, language, mentions, links, emojis, and formatting. Do not answer the message. Do not add explanations, labels, quotes, or markdown fences. Keep it about the same length. Avoid sexual, threatening, or hateful wording. ${prompt} ${tilde}`,
        text,
      ),
    );

    if (!rewritten || rewritten.length > 1900 || rewritten.length > text.length * 3) return text;
    return rewritten;
  } catch (error) {
    phoenix.log.warn(`[tsundere-talk] Failed to rewrite message: ${errorText(error)}`);
    return text;
  }
}

let headerButton: ReturnType<typeof phoenix.ui.addHeaderButton> | undefined;

function headerLabel(): string {
  return `Tsundere Talk: ${settings.rewriteEnabled ? "On" : "Off"}`;
}

headerButton = phoenix.ui.addHeaderButton({
  icon: "res://ic_mana_chat_speak",
  label: headerLabel(),
  onPress() {
    settings.rewriteEnabled = !settings.rewriteEnabled;
    headerButton?.update({ label: headerLabel() });
  },
});

const offRequest = phoenix.discord.onRequest({ method: "POST", pathPrefix: "/channels/" }, async req => {
  const path = req.path.split("?")[0];
  if (!/^\/channels\/[^/]+\/messages\/?$/.test(path)) return;

  const body = req.json<Record<string, unknown>>();
  if (!body || typeof body.content !== "string") return;
  const original = body.content;

  if (!settings.rewriteEnabled || !original.trim() || original.includes("`")) return;

  const rewritten = await tsunderify(original);
  if (rewritten !== original) return { body: { ...body, content: rewritten } };
});

phoenix.onUnload(() => {
  offRequest();
  headerButton?.();
});
