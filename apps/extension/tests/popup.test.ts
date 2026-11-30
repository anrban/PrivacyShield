// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";

describe("popup screenshot action", () => {
  beforeEach(() => {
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
      storage: { local: { get: vi.fn().mockResolvedValue({}) } },
      tabs: {
        query: vi
          .fn()
          .mockResolvedValue([{ id: 12, url: "https://chatgpt.com/" }]),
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
});
