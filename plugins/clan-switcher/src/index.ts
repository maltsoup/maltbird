/*
 * Adapted from MaltCord's src/testcordplugins/ClanSwitcher/index.ts for the Phoenix plugin API.
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

const settings = phoenix.settings.define({
  clans: {
    title: "Clan IDs",
    description: "Clan IDs (comma-separated)",
    type: "text",
    default: "",
  },
  intervalSeconds: {
    title: "Interval in seconds",
    description: "Interval between clan join attempts (in seconds)",
    type: "number",
    min: 1,
    max: 3600,
    step: 1,
    default: 5,
  },
});

let stopped = false;

async function run(): Promise<void> {
  const clanList = (settings.clans || "")
    .split(",")
    .map(c => c.trim())
    .filter(Boolean);
  const interval = Math.max(1, settings.intervalSeconds || 5) * 1000;

  if (clanList.length === 0) {
    phoenix.log.warn("clan-switcher: no clans configured");
    return;
  }

  let index = 0;
  while (!stopped) {
    try {
      await phoenix.sleep(Math.min(interval, 3_600_000));
    } catch (err) {
      phoenix.log.warn(`clan-switcher: timer stopped: ${String(err)}`);
      return;
    }
    if (stopped) return;

    const clanId = clanList[index % clanList.length];
    index++;
    try {
      // Phoenix sends the request with the signed-in session, so no token extraction is needed.
      const response = await phoenix.discord.put("/users/@me/clan", {
        identity_enabled: true,
        identity_guild_id: clanId,
      });
      if (!response.ok) {
        phoenix.log.warn(`clan-switcher: Discord answered ${response.status} for clan ${clanId}`);
      }
    } catch (err) {
      phoenix.log.error(`clan-switcher: request failed: ${String(err)}`);
    }
  }
}

phoenix.onUnload(() => {
  stopped = true;
});

run().catch(err => phoenix.log.error(`clan-switcher: ${String(err)}`));
