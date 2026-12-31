/*
 * Adapted from MaltCord's src/testcordplugins/vibeCheck/index.ts for the Phoenix plugin API.
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

const VIBES = [
  "✦ the vibes are immaculate ✦",
  "🌴 endless summer, endless mall 🌴",
  "📼 rewinding to a time that never was 📼",
  "🛍️ welcome to the mall, population: you 🛍️",
  "🌅 chasing a sunset that never sets 🌅",
  "💾 saving your aesthetic... done 💾",
  "🪩 disco ball energy detected 🪩",
  "🌊 floating on a sea of neon 🌊",
  "☎️ this call is being routed through 1987 ☎️",
  "🍹 sipping something pink by the fountain 🍹",
];

phoenix.commands.register({
  name: "vibe",
  description: "Send a random vaporwave vibe",
  execute() {
    return VIBES[Math.floor(Math.random() * VIBES.length)];
  },
});
