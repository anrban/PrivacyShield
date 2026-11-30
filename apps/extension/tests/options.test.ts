// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";

describe("network proof dashboard", () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <div id="sites"></div>
      <div id="entities"></div>
      <select id="mask-style"><option value="partial">Partial</option></select>
      <input id="threshold" type="range">
      <output id="threshold-value"></output>
      <button id="save-settings"></button>
      <select id="network-mode">
        <option value="strict">Strict</option>
        <option value="warn">Warn</option>
        <option value="audit">Audit</option>
      </select>
      <strong id="network-request-count"></strong>
      <strong id="network-masked-count"></strong>
      <strong id="network-failed-count"></strong>
      <table><tbody id="network-audit-rows"></tbody></table>
      <button id="export-network-audit"></button>
      <button id="clear-network-audit"></button>
      <p id="status"></p>
    `;
    const auditEntry = {
      id: "00000000-0000-4000-8000-000000000001",
      timestamp: "2026-01-01T00:00:00.000Z",
      site: "chatgpt",
      method: "POST",
      mode: "strict",
      outcome: "masked",
      summary: { EMAIL: 1 },
      durationMs: 8,
    };
    vi.stubGlobal("chrome", {
      storage: {
        local: {
          get: vi
            .fn()
            .mockImplementation((key: string) =>
              Promise.resolve(
                key === "privacyShieldNetworkAudit"
                  ? { [key]: [auditEntry] }
                  : {},
              ),
            ),
          set: vi.fn().mockResolvedValue(undefined),
        },
        onChanged: { addListener: vi.fn() },
      },
    });
  });

  it("renders metadata summaries without request contents", async () => {
    await import("../src/options");
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(document.querySelector("#network-request-count")?.textContent).toBe(
      "1",
    );
    expect(document.querySelector("#network-masked-count")?.textContent).toBe(
      "1",
    );
    expect(
      document.querySelector("#network-audit-rows")?.textContent,
    ).toContain("EMAIL × 1");
    expect(
      document.querySelector("#network-audit-rows")?.textContent,
    ).not.toContain("private.person@example.test");
  });
});
