/*
 * Adapted from MaltCord's src/testcordplugins/embeddedURLs/index.ts for the Phoenix plugin API.
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

const settings = phoenix.settings.define({
  rewriteInMessages: {
    title: "Rewrite every social link in a message",
    description: "Rewrite every social link in a message, not just messages containing a single URL.",
    type: "switch",
    default: false,
  },
  enableTwitter: {
    title: "Rewrite Twitter and X links",
    description: "Rewrite Twitter and X links.",
    type: "switch",
    default: true,
  },
  twitterProvider: {
    title: "Twitter and X embed provider",
    description: "Embed provider hostname for Twitter and X.",
    type: "text",
    default: "www.fxtwitter.com",
  },
  enableInstagram: {
    title: "Rewrite Instagram links",
    description: "Rewrite Instagram links.",
    type: "switch",
    default: true,
  },
  instagramProvider: {
    title: "Instagram embed provider",
    description: "Embed provider hostname for Instagram.",
    type: "text",
    default: "www.kkinstagram.com",
  },
  enableTiktok: {
    title: "Rewrite TikTok links",
    description: "Rewrite TikTok links.",
    type: "switch",
    default: true,
  },
  tiktokProvider: {
    title: "TikTok embed provider",
    description: "Embed provider hostname for TikTok.",
    type: "text",
    default: "www.tnktok.com",
  },
  enableReddit: {
    title: "Rewrite Reddit links",
    description: "Rewrite Reddit links.",
    type: "switch",
    default: false,
  },
  redditProvider: {
    title: "Reddit embed provider",
    description: "Embed provider hostname for Reddit.",
    type: "text",
    default: "vxreddit.com",
  },
  enableBluesky: {
    title: "Rewrite Bluesky links",
    description: "Rewrite Bluesky links.",
    type: "switch",
    default: false,
  },
  blueskyProvider: {
    title: "Bluesky embed provider",
    description: "Embed provider hostname for Bluesky.",
    type: "text",
    default: "bskye.app",
  },
});

function validProvider(value: unknown): true | string {
  return (
    (typeof value === "string" &&
      value.length <= 253 &&
      /^(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+[a-z]{2,63}$/i.test(value)) ||
    "Enter a hostname only, without a protocol, path or port."
  );
}

interface ParsedUrl {
  protocol: string;
  hostname: string;
  host: string;
  pathname: string;
  search: string;
  hash: string;
  hasCredentials: boolean;
  origin: string;
}

// QuickJS has no URL constructor, so parse the absolute http(s) URLs the plugin rewrites.
// The checks that matter here are protocol, credentials, port and the host/origin rules.
function parseUrl(originalUrl: string): ParsedUrl | null {
  const value = originalUrl.replace(/^[\u0000-\u0020]+|[\u0000-\u0020]+$/g, "");
  const match = /^([a-zA-Z][a-zA-Z0-9+.-]*):\/\/([^/?#]*)([^?#]*)(\?[^#]*)?(#.*)?$/.exec(value);
  if (!match) return null;

  const protocol = match[1].toLowerCase() + ":";
  let authority = match[2];
  let hasCredentials = false;
  const at = authority.lastIndexOf("@");
  if (at >= 0) {
    hasCredentials = at > 0;
    authority = authority.slice(at + 1);
  }

  let hostname: string;
  let port = "";
  if (authority.startsWith("[")) {
    const close = authority.indexOf("]");
    if (close < 0) return null;
    hostname = authority.slice(0, close + 1).toLowerCase();
    const rest = authority.slice(close + 1);
    if (rest) {
      if (!rest.startsWith(":")) return null;
      port = rest.slice(1);
    }
  } else {
    const colon = authority.lastIndexOf(":");
    if (colon >= 0) {
      hostname = authority.slice(0, colon).toLowerCase();
      port = authority.slice(colon + 1);
    } else {
      hostname = authority.toLowerCase();
    }
  }

  hostname = hostname.replace(/\.+$/, "");
  if (!hostname) return null;

  if ((protocol === "https:" && port === "443") || (protocol === "http:" && port === "80")) {
    port = "";
  }
  if (port && !/^\d+$/.test(port)) return null;

  const pathname = match[3] || "/";
  const search = match[4] || "";
  const hash = match[5] || "";
  const host = port ? `${hostname}:${port}` : hostname;
  return {
    protocol,
    hostname,
    host,
    pathname,
    search,
    hash,
    hasCredentials,
    origin: `${protocol}//${host}`,
  };
}

function replaceUrl(originalUrl: string): string {
  const url = parseUrl(originalUrl);
  if (!url) return originalUrl;

  const {
    enableTwitter,
    twitterProvider,
    enableInstagram,
    instagramProvider,
    enableTiktok,
    tiktokProvider,
    enableReddit,
    redditProvider,
    enableBluesky,
    blueskyProvider,
    rewriteInMessages,
  } = settings;

  if (
    !(url.protocol === "https:" || (rewriteInMessages && url.protocol === "http:")) ||
    url.hasCredentials ||
    /:\d+$/.test(url.host)
  ) {
    return originalUrl;
  }

  const host = url.hostname.replace(/^www\./, "");
  if (
    !rewriteInMessages &&
    ["x.com", "twitter.com", "instagram.com", "tiktok.com", "vt.tiktok.com", "vm.tiktok.com"].includes(host) &&
    ![
      "https://www.tiktok.com",
      "https://vt.tiktok.com",
      "https://x.com",
      "https://www.twitter.com",
      "https://www.instagram.com",
    ].includes(url.origin)
  ) {
    return originalUrl;
  }

  const provider =
    (host === "x.com" || host === "twitter.com") && enableTwitter
      ? twitterProvider
      : host === "instagram.com" && enableInstagram
        ? instagramProvider
        : ["tiktok.com", "vt.tiktok.com", "vm.tiktok.com"].includes(host) && enableTiktok
          ? tiktokProvider
          : ["reddit.com", "old.reddit.com", "m.reddit.com", "redd.it"].includes(host) && enableReddit
            ? redditProvider
            : host === "bsky.app" && enableBluesky
              ? blueskyProvider
              : "";

  if (validProvider(provider) !== true) return originalUrl;
  return `https://${provider}${url.pathname}${url.search}${rewriteInMessages ? url.hash : ""}`;
}

function rewriteContent(content: string): string {
  if (!settings.rewriteInMessages) {
    return /^https:\/\/[^\s<>`]+$/.test(content.trim()) ? replaceUrl(content) : content;
  }
  return content.replace(
    /(`+)[\s\S]*?(?:(?<!`)\1(?!`)|(?![\s\S]))|^~{3,}[^\n]*\n[\s\S]*?(?:\n~{3,}[ \t]*(?=\n|$)|(?![\s\S]))|<https?:\/\/[^<>\s]+>|https?:\/\/[^\s<>`]+/gm,
    token => {
      if (!/^https?:\/\//.test(token)) return token;
      let link = token.replace(/[.,!;:'"\]]+$/, "");
      const opens = link.match(/\(/g)?.length ?? 0;
      while (link.endsWith(")") && (link.match(/\)/g)?.length ?? 0) > opens) {
        link = link.slice(0, -1);
      }
      return replaceUrl(link) + token.slice(link.length);
    }
  );
}

phoenix.messages.onSend(text => rewriteContent(text));
