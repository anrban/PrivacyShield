import type { SiteId } from "./settings";

export interface SiteConfig {
  id?: SiteId;
  generic?: boolean;
  inputSelectors: readonly string[];
  sendButtonSelectors: readonly string[];
}

export const GENERIC_SITE: SiteConfig = {
  generic: true,
  inputSelectors: [
    "textarea[placeholder]",
    "textarea[aria-label]",
    'input[type="text"][placeholder]',
    'input[type="search"][placeholder]',
    '[contenteditable="true"][role="textbox"]',
    '[contenteditable="true"][aria-label]',
    '[contenteditable="true"][data-placeholder]',
  ],
  sendButtonSelectors: [
    'button[aria-label*="send" i]',
    '[role="button"][aria-label*="send" i]',
    'button[data-testid*="send" i]',
    'button[type="submit"]',
  ],
};

export function isPromptFieldContext(values: readonly string[]): boolean {
  if (
    values.some((value) =>
      /\b(email|password|username|search|telephone|phone|otp)\b/i.test(value),
    )
  ) {
    return false;
  }
  return values.some((value) =>
    /(?:^|[\s_-])(prompt|message|ask|chat|question|assistant)(?:$|[\s_-])/i.test(
      value,
    ),
  );
}

const configs: Record<SiteId, SiteConfig> = {
  chatgpt: {
    id: "chatgpt",
    inputSelectors: [
      "#prompt-textarea",
      'textarea[data-testid="prompt-textarea"]',
      '[contenteditable="true"][data-placeholder]',
      "form textarea",
    ],
    sendButtonSelectors: [
      'button[data-testid="send-button"]',
      'button[aria-label*="Send"]',
      '[role="button"][aria-label*="Send"]',
    ],
  },
  claude: {
    id: "claude",
    inputSelectors: [
      '[contenteditable="true"].ProseMirror',
      '[contenteditable="true"][data-placeholder]',
      'fieldset div[contenteditable="true"]',
      "textarea",
    ],
    sendButtonSelectors: [
      'button[aria-label*="Send"]',
      'button[data-testid*="send"]',
      'button[type="submit"]',
    ],
  },
  gemini: {
    id: "gemini",
    inputSelectors: [
      'rich-textarea [contenteditable="true"]',
      'div[contenteditable="true"][aria-label]',
      "textarea",
    ],
    sendButtonSelectors: [
      'button[aria-label*="Send"]',
      'button[aria-label*="Submit"]',
      'button[type="submit"]',
    ],
  },
  perplexity: {
    id: "perplexity",
    inputSelectors: [
      "textarea[placeholder]",
      '[contenteditable="true"][data-placeholder]',
      'div[contenteditable="true"][role="textbox"]',
    ],
    sendButtonSelectors: [
      'button[aria-label*="Submit"]',
      'button[aria-label*="Send"]',
      'button[data-testid*="submit"]',
    ],
  },
  localhost: {
    id: "localhost",
    inputSelectors: [
      "textarea",
      '[contenteditable="true"]',
      'input[type="text"]',
    ],
    sendButtonSelectors: [
      'button[type="submit"]',
      'button[aria-label*="Send"]',
      'button[data-testid*="send"]',
    ],
  },
};

export function siteForHost(hostname: string): SiteConfig | undefined {
  const host = hostname.toLowerCase();
  if (host === "chatgpt.com" || host.endsWith(".chatgpt.com")) {
    return configs.chatgpt;
  }
  if (host === "claude.ai" || host.endsWith(".claude.ai")) {
    return configs.claude;
  }
  if (host === "gemini.google.com" || host.endsWith(".gemini.google.com")) {
    return configs.gemini;
  }
  if (
    host === "www.perplexity.ai" ||
    host === "perplexity.ai" ||
    host.endsWith(".perplexity.ai")
  ) {
    return configs.perplexity;
  }
  if (host === "localhost" || host === "127.0.0.1") {
    return configs.localhost;
  }
  return undefined;
}
