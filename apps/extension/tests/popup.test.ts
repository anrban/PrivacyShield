// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";

const { startImageRedaction } = vi.hoisted(() => ({
  startImageRedaction: vi.fn(),
}));

vi.mock("../src/image-client", () => ({ startImageRedaction }));

describe("popup screenshot action", () => {
  beforeEach(() => {
    vi.resetModules();
    startImageRedaction.mockReset();
    document.body.innerHTML = `
      <input id="protection-toggle" type="checkbox">
      <select id="mode"></select>
      <button id="sanitize-page"></button>
      <input id="image-file" type="file">
      <button id="redact-image"></button>
      <button id="capture-image"></button>
      <button id="cancel-image"></button>
      <img id="image-preview">
      <a id="download-image"></a>
      <p id="image-status"></p>
      <button id="open-options"></button>
      <p id="site-name"></p>
      <p id="status"></p>
    `;
    vi.stubGlobal("chrome", {
      storage: {
        local: {
          get: vi
            .fn()
            .mockResolvedValue({ privacyShieldSettings: { mode: "balanced" } }),
          set: vi.fn().mockResolvedValue(undefined),
        },
      },
      permissions: {
        contains: vi.fn().mockResolvedValue(true),
        request: vi.fn().mockResolvedValue(true),
        remove: vi.fn().mockResolvedValue(true),
      },
      runtime: {
        getURL: vi.fn((path: string) => `chrome-extension://test/${path}`),
      },
      tabs: {
        query: vi
          .fn()
          .mockResolvedValue([{ id: 12, url: "https://chatgpt.com/" }]),
        captureVisibleTab: vi
          .fn()
          .mockResolvedValue("data:image/png;base64,ZmFrZQ=="),
      },
    });
  });

  it("enables active-tab capture after settings initialize", async () => {
    await import("../src/popup");
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(
      (document.querySelector("#capture-image") as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it("passes the captured tab image to local redaction", async () => {
    startImageRedaction.mockReturnValue({
      result: new Promise(() => undefined),
      cancel: vi.fn(),
    });

    await import("../src/popup");
    await new Promise((resolve) => setTimeout(resolve, 0));
    document.querySelector<HTMLButtonElement>("#capture-image")?.click();

    await vi.waitFor(() => expect(startImageRedaction).toHaveBeenCalledOnce());

    const [file, mode, scanOptions, assets] = startImageRedaction.mock.calls[0];
    expect(chrome.tabs.captureVisibleTab).toHaveBeenCalledWith({
      format: "png",
    });
    expect(file).toBeInstanceOf(File);
    expect(file.name).toBe("screenshot.png");
    expect(file.type).toBe("image/png");
    expect(file.size).toBe(4);
    expect(mode).toBe("balanced");
    expect(scanOptions).toMatchObject({ threshold: 0.68 });
    expect(assets.tesseractLangPath).toBe("chrome-extension://test/vision/");
    expect(document.querySelector("#image-status")?.textContent).toContain(
      "Preparing local image scan",
    );
  });

  it("requests optional broad access before enabling generic site coverage", async () => {
    vi.mocked(chrome.tabs.query).mockResolvedValue([
      { id: 12, url: "https://ai.example/" } as chrome.tabs.Tab,
    ]);

    await import("../src/popup");
    await new Promise((resolve) => setTimeout(resolve, 0));
    const toggle =
      document.querySelector<HTMLInputElement>("#protection-toggle");
    if (!toggle) throw new Error("Protection toggle is missing");
    toggle.checked = true;
    toggle.dispatchEvent(new Event("change"));

    await vi.waitFor(() =>
      expect(chrome.storage.local.set).toHaveBeenCalledWith(
        expect.objectContaining({
          privacyShieldSettings: expect.objectContaining({
            protectAllSites: true,
          }),
        }),
      ),
    );
    expect(chrome.permissions.request).toHaveBeenCalledWith({
      origins: ["http://*/*", "https://*/*"],
    });
  });

  it("removes optional broad access when generic site coverage is disabled", async () => {
    vi.mocked(chrome.tabs.query).mockResolvedValue([
      { id: 12, url: "https://ai.example/" } as chrome.tabs.Tab,
    ]);

    await import("../src/popup");
    await new Promise((resolve) => setTimeout(resolve, 0));
    const toggle =
      document.querySelector<HTMLInputElement>("#protection-toggle");
    if (!toggle) throw new Error("Protection toggle is missing");
    toggle.checked = true;
    toggle.dispatchEvent(new Event("change"));
    await vi.waitFor(() =>
      expect(chrome.storage.local.set).toHaveBeenCalledWith(
        expect.objectContaining({
          privacyShieldSettings: expect.objectContaining({
            protectAllSites: true,
          }),
        }),
      ),
    );
    expect(toggle.checked).toBe(true);
    toggle.checked = false;
    toggle.dispatchEvent(new Event("change"));

    await vi.waitFor(() =>
      expect(chrome.permissions.remove).toHaveBeenCalledWith({
        origins: ["http://*/*", "https://*/*"],
      }),
    );
    expect(chrome.storage.local.set).toHaveBeenCalledWith(
      expect.objectContaining({
        privacyShieldSettings: expect.objectContaining({
          protectAllSites: false,
        }),
      }),
    );
  });
});
