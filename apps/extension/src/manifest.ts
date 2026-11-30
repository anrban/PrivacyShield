import type { ManifestV3Export } from "@crxjs/vite-plugin";

const manifest: ManifestV3Export = {
  manifest_version: 3,
  name: "PrivacyShield",
  version: "0.1.0",
  description: "On-device PII and credential redaction.",
  permissions: [
    "storage",
    "activeTab",
    "scripting",
    "offscreen",
    "clipboardWrite",
  ],
  host_permissions: [
    "https://chatgpt.com/*",
    "https://claude.ai/*",
    "https://gemini.google.com/*",
    "https://www.perplexity.ai/*",
    "http://localhost/*",
  ],
  background: {
    service_worker: "src/background.ts",
    type: "module",
  },
  action: {
    default_popup: "popup.html",
  },
  options_page: "options.html",
  content_scripts: [
    {
      matches: [
        "https://chatgpt.com/*",
        "https://claude.ai/*",
        "https://gemini.google.com/*",
        "https://www.perplexity.ai/*",
        "http://localhost/*",
      ],
      js: ["src/network-main.ts"],
      run_at: "document_start",
      world: "MAIN",
    },
    {
      matches: [
        "https://chatgpt.com/*",
        "https://claude.ai/*",
        "https://gemini.google.com/*",
        "https://www.perplexity.ai/*",
        "http://localhost/*",
      ],
      js: ["src/content.ts"],
      run_at: "document_idle",
    },
  ],
  content_security_policy: {
    extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self';",
  },
};

export default manifest;
