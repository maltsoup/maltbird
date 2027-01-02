export default {
  description: "Pick Windows apps to hide from screen capture and Discord screen share",
  version: "1.0.1",
  author: "maltsoup",
  platform: "windows-x86_64",
  warning: "Loads a native helper that sets Windows capture exclusion on the windows you select (including by injecting into their owning processes). 64-bit Windows apps only; elevated windows need Discord run as administrator.",
  permissions: ["native"],
};
