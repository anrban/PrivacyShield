// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { restoreTokens } from "@privacyshield/core";

const { redactMock, detectTierMock, startImageRedactionMock } = vi.hoisted(
  () => ({
    redactMock: vi.fn(),
    detectTierMock: vi.fn(),
    startImageRedactionMock: vi.fn(),
  }),
);

vi.mock("../src/image-client", () => ({
  startImageRedaction: startImageRedactionMock,
}));

vi.mock("@privacyshield/core", () => ({
  buildAuditRecord: vi.fn(),
  detectTier: detectTierMock,
  InMemoryTokenVault: class {
    getOrCreate() {
      return "[EMAIL_session_1]";
    }

    getValue() {
      return undefined;
    }

    clear() {}
  },
  redact: redactMock,
  restoreTokens: vi.fn((text: string) => text),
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
    <input id="include-names" type="checkbox">
    <textarea id="input-text"></textarea><textarea id="output-text"></textarea>
    <p id="text-status"></p><button id="redact-text"></button>
    <button id="copy-text"></button><button id="clear-text"></button>
    <button id="restore-tokens"></button><button id="clear-token-vault"></button>
    <p id="token-status"></p>
    <input id="image-file" type="file"><p id="image-name"></p>
    <div id="image-selection" hidden>
      <img id="image-source-preview">
      <div id="selection-surface" tabindex="0" aria-pressed="false"></div>
      <div id="selection-box" hidden></div>
      <p id="selection-status"></p>
      <button id="mask-entire-image"></button>
      <button id="clear-image-selection"></button>
    </div>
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
    startImageRedactionMock.mockReset();
    vi.mocked(restoreTokens).mockClear();
    detectTierMock.mockReturnValue({ tier: "balanced", reason: "test" });
    Reflect.deleteProperty(navigator, "serviceWorker");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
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

  it("passes opt-in name heuristics and restores session tokens only on request", async () => {
    redactMock.mockResolvedValue({
      sanitized: "[EMAIL_demo_1]",
      findings: [{ type: "EMAIL" }],
      audit: auditRecord(),
    });
    await import("../src/main");
    document.querySelector<HTMLSelectElement>("#mask-style")!.value = "token";
    document.querySelector<HTMLInputElement>("#include-names")!.checked = true;
    document.querySelector<HTMLTextAreaElement>("#input-text")!.value =
      "Name: Ada Lovelace";
    document.querySelector<HTMLButtonElement>("#redact-text")!.click();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(redactMock).toHaveBeenCalledWith(
      "Name: Ada Lovelace",
      expect.objectContaining({
        maskStyle: "token",
        includeNamesAndAddresses: true,
        tokenVault: expect.any(Object),
      }),
    );
    expect(
      document.querySelector<HTMLButtonElement>("#restore-tokens")!.disabled,
    ).toBe(false);
    document.querySelector<HTMLButtonElement>("#restore-tokens")!.click();
    expect(restoreTokens).toHaveBeenCalledWith(
      "[EMAIL_demo_1]",
      expect.any(Object),
    );
  });

  it("passes a manually selected full-document region to the image worker", async () => {
    const nativeUrl = URL;
    class MockUrl extends nativeUrl {}
    Object.defineProperties(MockUrl, {
      createObjectURL: {
        value: vi.fn().mockReturnValue("blob:local-image"),
      },
      revokeObjectURL: { value: vi.fn() },
    });
    vi.stubGlobal("URL", MockUrl);
    startImageRedactionMock.mockReturnValue({
      result: new Promise(() => undefined),
      cancel: vi.fn(),
    });

    await import("../src/main");
    const mode = document.querySelector<HTMLSelectElement>("#mode")!;
    mode.value = "balanced";
    const imageInput = document.querySelector<HTMLInputElement>("#image-file")!;
    const image = new File(["synthetic image"], "fictional-id.png", {
      type: "image/png",
    });
    Object.defineProperty(imageInput, "files", {
      configurable: true,
      value: [image],
    });
    imageInput.dispatchEvent(new Event("change"));

    const preview = document.querySelector<HTMLImageElement>(
      "#image-source-preview",
    )!;
    Object.defineProperty(preview, "naturalWidth", {
      configurable: true,
      value: 400,
    });
    Object.defineProperty(preview, "naturalHeight", {
      configurable: true,
      value: 200,
    });
    preview.dispatchEvent(new Event("load"));

    const surface =
      document.querySelector<HTMLDivElement>("#selection-surface")!;
    vi.spyOn(surface, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      width: 200,
      height: 100,
      right: 200,
      bottom: 100,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    dispatchPointer(surface, "pointerdown", 20, 10);
    dispatchPointer(surface, "pointermove", 150, 70);
    dispatchPointer(surface, "pointerup", 150, 70);
    expect(surface.getAttribute("aria-pressed")).toBe("true");
    document.querySelector<HTMLButtonElement>("#process-image")!.click();

    await vi.waitFor(() =>
      expect(startImageRedactionMock).toHaveBeenCalledOnce(),
    );
    expect(startImageRedactionMock.mock.calls[0][5]).toEqual([
      { left: 40, top: 20, width: 260, height: 120 },
    ]);
  });

  it("allows whole-image masking in Fast mode without automatic detection", async () => {
    const nativeUrl = URL;
    class MockUrl extends nativeUrl {}
    Object.defineProperties(MockUrl, {
      createObjectURL: {
        value: vi.fn().mockReturnValue("blob:local-image"),
      },
      revokeObjectURL: { value: vi.fn() },
    });
    vi.stubGlobal("URL", MockUrl);
    startImageRedactionMock.mockReturnValue({
      result: new Promise(() => undefined),
      cancel: vi.fn(),
    });

    await import("../src/main");
    const imageInput = document.querySelector<HTMLInputElement>("#image-file")!;
    const image = new File(["synthetic image"], "fictional-id.png", {
      type: "image/png",
    });
    Object.defineProperty(imageInput, "files", {
      configurable: true,
      value: [image],
    });
    imageInput.dispatchEvent(new Event("change"));

    const preview = document.querySelector<HTMLImageElement>(
      "#image-source-preview",
    )!;
    Object.defineProperty(preview, "naturalWidth", {
      configurable: true,
      value: 320,
    });
    Object.defineProperty(preview, "naturalHeight", {
      configurable: true,
      value: 180,
    });
    preview.dispatchEvent(new Event("load"));
    document.querySelector<HTMLSelectElement>("#mode")!.value = "fast";
    document.querySelector<HTMLButtonElement>("#mask-entire-image")!.click();
    expect(
      document
        .querySelector("#selection-surface")
        ?.getAttribute("aria-pressed"),
    ).toBe("true");
    document.querySelector<HTMLButtonElement>("#process-image")!.click();

    await vi.waitFor(() =>
      expect(startImageRedactionMock).toHaveBeenCalledOnce(),
    );
    expect(startImageRedactionMock.mock.calls[0][1]).toBe("fast");
    expect(startImageRedactionMock.mock.calls[0][5]).toEqual([
      { left: 0, top: 0, width: 320, height: 180 },
    ]);
  });
});

function dispatchPointer(
  target: HTMLElement,
  type: string,
  clientX: number,
  clientY: number,
): void {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperties(event, {
    clientX: { value: clientX },
    clientY: { value: clientY },
    pointerId: { value: 1 },
  });
  target.dispatchEvent(event);
}
