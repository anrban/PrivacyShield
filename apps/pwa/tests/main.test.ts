// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";

const { redactMock, detectTierMock } = vi.hoisted(() => ({
  redactMock: vi.fn(),
  detectTierMock: vi.fn(),
}));

vi.mock("@privacyshield/core", () => ({
  buildAuditRecord: vi.fn(),
  detectTier: detectTierMock,
  redact: redactMock,
  version: "0.1.0",
}));

function installPage(): void {
  document.body.innerHTML = `
    <span id="version"></span><span id="version-footer"></span>
    <select id="mode">
      <option value="auto">Auto</option><option value="fast">Fast</option>
      <option value="balanced">Balanced</option><option value="deep">Deep</option>
    </select>
    <select id="mask-style">
      <option value="full">Full</option><option value="partial">Partial</option>
      <option value="token">Token</option>
    </select>
    <p id="tier-description"></p><p id="status"></p>
    <textarea id="input-text"></textarea><textarea id="output-text"></textarea>
    <p id="text-status"></p><button id="redact-text"></button>
    <button id="copy-text"></button><button id="clear-text"></button>
    <input id="image-file" type="file"><p id="image-name"></p>
    <button id="process-image"></button><button id="cancel-image"></button>
    <p id="image-status"></p><img id="image-preview"><a id="download-image"></a>
    <p id="audit-count"></p><ul id="audit-list"></ul>
    <button id="export-json"></button><button id="export-csv"></button>
    <button id="clear-audit"></button><span id="offline-status"></span>
  `;
}

function auditRecord() {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    timestamp: "2026-01-01T00:00:00.000Z",
    source: "text",
    mode: "fast",
    summary: { EMAIL: 1 },
    items: [
      {
        type: "EMAIL",
        start: 8,
        end: 31,
        confidence: 0.99,
        validator: "format",
        maskStyle: "full",
        hash: "a1b2c3",
      },
    ],
    durationMs: 4,
    networkCallsMade: 0,
  };
}

describe("PWA local text workflow", () => {
  beforeEach(() => {
    vi.resetModules();
    installPage();
    redactMock.mockReset();
    detectTierMock.mockReset();
    detectTierMock.mockReturnValue({ tier: "balanced", reason: "test" });
    Reflect.deleteProperty(navigator, "serviceWorker");
  });

  it("shows only the sanitized result and metadata summary", async () => {
    redactMock.mockResolvedValue({
      sanitized: "Contact [EMAIL]",
      findings: [{ type: "EMAIL" }],
      audit: auditRecord(),
    });
    const mode = document.querySelector<HTMLSelectElement>("#mode")!;
    mode.value = "fast";
    const input = document.querySelector<HTMLTextAreaElement>("#input-text")!;
    input.value = "Contact private.person@example.test";

    await import("../src/main");
    document.querySelector<HTMLButtonElement>("#redact-text")!.click();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(redactMock).toHaveBeenCalledWith(
      "Contact private.person@example.test",
      expect.objectContaining({ mode: "fast", source: "text" }),
    );
    expect(
      document.querySelector<HTMLTextAreaElement>("#output-text")!.value,
    ).toBe("Contact [EMAIL]");
    expect(document.querySelector("#audit-list")?.textContent).toContain(
      "EMAIL × 1",
    );
    expect(document.querySelector("#audit-list")?.textContent).not.toContain(
      "private.person@example.test",
    );
  });

  it("receives shared text through the service-worker bridge without putting it in the URL", async () => {
    const postMessage = vi.fn();
    let messageListener: ((event: MessageEvent<unknown>) => void) | undefined;
    const registration = { active: { postMessage } };
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: {
        addEventListener: vi.fn(
          (type: string, listener: typeof messageListener) => {
            if (type === "message") messageListener = listener;
          },
        ),
        register: vi.fn().mockResolvedValue(registration),
        ready: Promise.resolve(registration),
        controller: null,
      },
    });
    history.pushState(null, "", "/?share=share-token");

    await import("../src/main");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(postMessage).toHaveBeenCalledWith({
      type: "privacyShield:share:ready",
      token: "share-token",
    });

    messageListener?.(
      new MessageEvent("message", {
        data: {
          type: "privacyShield:share:data",
          token: "share-token",
          text: "Shared local text",
          files: [],
        },
      }),
    );
    expect(
      document.querySelector<HTMLTextAreaElement>("#input-text")!.value,
    ).toBe("Shared local text");
    expect(location.search).toBe("");
  });
});
