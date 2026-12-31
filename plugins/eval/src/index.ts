/*
 * Adapted from MaltCord's src/testcordplugins/eval/index.ts and shared.ts for the Phoenix plugin API.
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

const CONTENT_LIMIT = 2000;

function stringify(value: unknown): string {
  if (typeof value === "string") return value;
  if (value instanceof Error) return value.stack || `${value.name}: ${value.message}`;
  if (value === undefined) return "undefined";
  if (typeof value === "function") return value.toString();

  try {
    return JSON.stringify(value, null, 2) ?? String(value);
  } catch {
    return String(value);
  }
}

function prepare(code: string): string {
  const script = code.trim().replace(/^`{3}(js|javascript)?\n?/, "").replace(/\n?`{3}$/, "").trim();
  return script.includes("await") ? `(async () => { ${script} })()` : script;
}

function fence(body: string, lang = ""): string {
  const ticks = body.includes("```") ? "````" : "```";
  return `${ticks}${lang}\n${body}\n${ticks}`;
}

function report(code: string, result: unknown, logged: string[]): string {
  const output = [stringify(result), ...logged].filter(Boolean).join("\n\n");
  const content = `${fence(code)}\n${fence(output, "js")}`;

  if (content.length <= CONTENT_LIMIT) return content;
  return `${content.slice(0, CONTENT_LIMIT - 60)}\n... output truncated, ${content.length} characters total`;
}

async function run(code: string): Promise<string> {
  const script = prepare(code);
  let result: unknown;
  try {
    result = await (0, eval)(script);
  } catch (error) {
    result = error;
  }
  return report(script, result, []);
}

phoenix.commands.register({
  name: "eval",
  description: "Run JavaScript in your client. You are running this at your own risk.",
  options: [
    {
      name: "code",
      description: "The code to run",
      type: "string",
      required: true,
    },
    {
      name: "send",
      description: "Post the result in chat instead of only showing it to you",
      type: "boolean",
      required: false,
    },
  ],
  async execute(args, ctx) {
    const codeValue = ctx.options?.code;
    const code = typeof codeValue === "string" ? codeValue : args;
    const content = await run(code);
    const sendValue = ctx.options?.send;
    const send = sendValue === true || sendValue === "true";

    if (send) {
      await phoenix.discord.post(`/channels/${ctx.channelId}/messages`, { content });
    } else {
      ctx.reply(content);
    }
  },
});
