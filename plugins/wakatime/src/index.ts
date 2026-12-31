/*
 * Adapted from MaltCord's src/testcordplugins/Wakatime/index.tsx and native.ts for the Phoenix plugin API.
 * Copyright (c) 2024 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

const HEARTBEAT_URL = "https://api.wakatime.com/api/v1/users/current/heartbeats";
const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

let generation = 0;
let running = true;
let inFlight = false;

function base64Ascii(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i += 3) {
    const a = text.charCodeAt(i) & 0xff;
    const hasB = i + 1 < text.length;
    const hasC = i + 2 < text.length;
    const b = hasB ? text.charCodeAt(i + 1) & 0xff : 0;
    const c = hasC ? text.charCodeAt(i + 2) & 0xff : 0;
    out += BASE64[a >> 2];
    out += BASE64[((a & 3) << 4) | (b >> 4)];
    out += hasB ? BASE64[((b & 15) << 2) | (c >> 6)] : "=";
    out += hasC ? BASE64[c & 63] : "=";
  }
  return out;
}

const settings = phoenix.settings.define({
  sendHeartbeats: {
    title: "Send heartbeats",
    description: "Send WakaTime heartbeats using your own API key",
    type: "switch",
    default: false,
    onChange(value) {
      if (!value) generation++;
    },
  },
  apiKey: {
    title: "WakaTime API key",
    description: "Your own WakaTime API key (starts with waka_). Leave empty to disable requests.",
    type: "secret",
    default: "",
  },
  debug: {
    title: "Debug logging",
    description: "Enable debug logging",
    type: "switch",
    default: false,
  },
  machineName: {
    title: "Machine name",
    description: "Machine name sent with heartbeats",
    type: "text",
    default: "TestCord User",
  },
  projectName: {
    title: "Project name",
    description: "Project name sent with heartbeats",
    type: "text",
    default: "Discord",
  },
});

async function sendHeartbeat(): Promise<void> {
  if (inFlight || !running || !settings.sendHeartbeats || !settings.apiKey) return;

  const key = settings.apiKey;
  if (!/^waka_[A-Za-z0-9_-]{1,200}$/.test(key)) {
    phoenix.log.warn("wakatime: invalid API key, expected a key starting with waka_");
    return;
  }

  const machine = settings.machineName ?? "";
  const project = settings.projectName ?? "";
  if (
    typeof machine !== "string" ||
    typeof project !== "string" ||
    machine.length > 200 ||
    project.length > 200 ||
    /[\r\n\0]/.test(machine + project)
  ) {
    phoenix.log.warn("wakatime: machine and project names must be at most 200 characters without line breaks");
    return;
  }

  inFlight = true;
  const requestGeneration = generation;
  try {
    const headers: Record<string, string> = {
      Authorization: `Basic ${base64Ascii(key + ":")}`,
      "Content-Type": "application/json",
    };
    if (machine) headers["X-Machine-Name"] = machine;

    const response = await phoenix.fetch(HEARTBEAT_URL, {
      method: "POST",
      headers,
      body: JSON.stringify({
        time: Date.now() / 1000,
        entity: "Discord",
        type: "app",
        project: project || "Discord",
        plugin: "testcord/discord-wakatime",
      }),
    });

    if (requestGeneration !== generation) return;
    if (!response.ok) throw new Error(`WakaTime returned HTTP ${response.status}.`);
    if (settings.debug) phoenix.log.info("wakatime: heartbeat sent");
  } catch (error) {
    if (requestGeneration === generation) {
      const message =
        error && typeof error === "object" && "message" in error
          ? String((error as { message?: unknown }).message)
          : String(error);
      phoenix.log.warn(`wakatime: heartbeat failed: ${message}`);
    }
  } finally {
    inFlight = false;
  }
}

phoenix.onUnload(() => {
  running = false;
  generation++;
});

void (async () => {
  while (running) {
    await phoenix.sleep(120000);
    if (!running) break;
    await sendHeartbeat();
  }
})();
