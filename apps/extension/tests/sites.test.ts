import { describe, expect, it } from "vitest";

import { GENERIC_SITE, isPromptFieldContext, siteForHost } from "../src/sites";

describe("generic browser prompt detection", () => {
  it("uses only text fields with prompt-like metadata", () => {
    expect(GENERIC_SITE.inputSelectors).toContain("textarea[placeholder]");
    expect(GENERIC_SITE.inputSelectors).not.toContain("textarea");
    expect(isPromptFieldContext(["Message to the assistant"])).toBe(true);
    expect(isPromptFieldContext(["prompt-textarea"])).toBe(true);
    expect(isPromptFieldContext(["Email address"])).toBe(false);
    expect(isPromptFieldContext(["Search this website"])).toBe(false);
    expect(isPromptFieldContext(["Email address", "chat-form"])).toBe(false);
  });

  it("keeps configured AI sites on their existing site-specific configs", () => {
    expect(siteForHost("chatgpt.com")?.id).toBe("chatgpt");
    expect(siteForHost("claude.ai")?.generic).not.toBe(true);
    expect(siteForHost("example.ai")).toBeUndefined();
  });
});
