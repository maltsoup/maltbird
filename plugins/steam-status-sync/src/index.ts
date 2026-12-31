/*
 * Adapted from MaltCord's src/equicordplugins/steamStatusSync/index.tsx for the Phoenix plugin API.
 * Copyright (c) 2024 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

const STEAM_STATUSES = [
  { label: "Online", value: "online" },
  { label: "Away", value: "away" },
  { label: "Invisible", value: "invisible" },
  { label: "Offline (Disconnect Steam Chat)", value: "offline" },
  { label: "Disabled", value: "none" },
];

const settings = phoenix.settings.define({
  onlineStatus: {
    title: "Steam status when Online",
    description: "Steam status when on Online",
    type: "select",
    options: STEAM_STATUSES,
    default: "online",
  },
  idleStatus: {
    title: "Steam status when Idle",
    description: "Steam status when on Idle",
    type: "select",
    options: STEAM_STATUSES,
    default: "away",
  },
  dndStatus: {
    title: "Steam status when Do Not Disturb",
    description: "Steam status when on Do Not Disturb",
    type: "select",
    options: STEAM_STATUSES,
    default: "none",
  },
  invisibleStatus: {
    title: "Steam status when Invisible",
    description: "Steam status when on Invisible",
    type: "select",
    options: STEAM_STATUSES,
    default: "invisible",
  },
  goInvisibleIfActivityIsHidden: {
    title: "Invisible when game activity is hidden",
    description: "Always go invisible if hiding game activity on Discord",
    type: "switch",
    default: false,
  },
});

type ProtoField = {
  number: number;
  wire: number;
  value: number;
  bytes: Uint8Array | null;
};

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const B64_VALUES: number[] = [];
for (let i = 0; i < B64.length; i++) B64_VALUES[B64.charCodeAt(i)] = i;

function decodeBase64(text: string): Uint8Array | null {
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;

  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code === 61) break;
    let value = code < 128 ? B64_VALUES[code] : undefined;
    if (value === undefined) {
      if (code === 45) value = 62;
      else if (code === 95) value = 63;
      else continue;
    }
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 0xff);
    }
  }

  return bytes.length ? new Uint8Array(bytes) : null;
}

function readVarint(buf: Uint8Array, cursor: { i: number }): number | null {
  let result = 0;
  let shift = 0;
  while (cursor.i < buf.length && shift < 64) {
    const byte = buf[cursor.i++];
    result += (byte & 0x7f) * Math.pow(2, shift);
    if ((byte & 0x80) === 0) return result;
    shift += 7;
  }
  return null;
}

function parseFields(buf: Uint8Array): ProtoField[] | null {
  const fields: ProtoField[] = [];
  const cursor = { i: 0 };

  while (cursor.i < buf.length) {
    const key = readVarint(buf, cursor);
    if (key === null) return null;
    const number = Math.floor(key / 8);
    const wire = key % 8;

    if (wire === 0) {
      const value = readVarint(buf, cursor);
      if (value === null) return null;
      fields.push({ number, wire, value, bytes: null });
    } else if (wire === 1) {
      if (cursor.i + 8 > buf.length) return null;
      cursor.i += 8;
      fields.push({ number, wire, value: 0, bytes: null });
    } else if (wire === 2) {
      const length = readVarint(buf, cursor);
      if (length === null || cursor.i + length > buf.length) return null;
      const bytes = buf.subarray(cursor.i, cursor.i + length);
      cursor.i += length;
      fields.push({ number, wire, value: length, bytes });
    } else if (wire === 5) {
      if (cursor.i + 4 > buf.length) return null;
      cursor.i += 4;
      fields.push({ number, wire, value: 0, bytes: null });
    } else {
      return null;
    }
  }

  return fields;
}

function lastBytes(fields: ProtoField[], number: number): Uint8Array | null {
  let found: Uint8Array | null = null;
  for (const field of fields) {
    if (field.number === number && field.wire === 2 && field.bytes) found = field.bytes;
  }
  return found;
}

function ascii(bytes: Uint8Array): string {
  let text = "";
  for (let i = 0; i < bytes.length; i++) text += String.fromCharCode(bytes[i]);
  return text;
}

let currentStatus = "online";
let showCurrentGame = true;

function openSteam(status: string): void {
  if (typeof phoenix.ui.openUrl !== "function") return;
  phoenix.ui.openUrl(`steam://friends/status/${status}`);
}

function applyStatus(status: string, show: boolean): void {
  const selected: Record<string, string> = {
    online: settings.onlineStatus,
    idle: settings.idleStatus,
    dnd: settings.dndStatus,
    invisible: settings.invisibleStatus,
  };
  const steamStatus = selected[status];

  if (settings.goInvisibleIfActivityIsHidden && !show) {
    openSteam("invisible");
    return;
  }
  if (steamStatus === undefined || steamStatus === "none") return;
  openSteam(steamStatus);
}

function handleSettingsUpdate(payload: unknown): void {
  if (!payload || typeof payload !== "object") return;
  const update = payload as {
    settings?: { type?: unknown; proto?: unknown };
    partial?: unknown;
  };
  const updateSettings = update.settings;
  if (!updateSettings) return;
  if (updateSettings.type !== undefined && updateSettings.type !== 1) return;
  if (typeof updateSettings.proto !== "string") return;

  // USER_SETTINGS_PROTO_UPDATE carries the base64 PreloadedUserSettings protobuf. Decode only
  // the status section (field 11): status wrapper at field 1, showCurrentGame wrapper at field 3.
  const raw = decodeBase64(updateSettings.proto);
  if (!raw) return;
  const top = parseFields(raw);
  if (!top) return;

  const statusBytes = lastBytes(top, 11);
  if (!statusBytes) return;
  const statusFields = parseFields(statusBytes);
  if (!statusFields) return;

  let nextStatus: string | null = null;
  const statusWrapper = lastBytes(statusFields, 1);
  if (statusWrapper) {
    const wrapperFields = parseFields(statusWrapper);
    const textBytes = wrapperFields ? lastBytes(wrapperFields, 1) : null;
    if (textBytes) nextStatus = ascii(textBytes);
  }

  let nextShow: boolean | null = null;
  const showWrapper = lastBytes(statusFields, 3);
  if (showWrapper) {
    const wrapperFields = parseFields(showWrapper);
    if (wrapperFields) {
      nextShow = wrapperFields.some(field => field.number === 1 && field.wire === 0 && field.value !== 0);
    }
  }

  if (nextStatus === null && nextShow === null) return;

  const partial = update.partial === true;
  if (nextStatus !== null) currentStatus = nextStatus;
  else if (!partial) currentStatus = "online";

  if (nextShow !== null) showCurrentGame = nextShow;
  else if (!partial) showCurrentGame = true;

  applyStatus(currentStatus, showCurrentGame);
}

const settingsSignal = phoenix.gateway?.userSettingsProtoUpdate;
if (settingsSignal) {
  phoenix.on(settingsSignal, (payload: unknown) => handleSettingsUpdate(payload));
} else {
  phoenix.log.warn("steam-status-sync: USER_SETTINGS_PROTO_UPDATE is not available in this build");
}
