import { describe, expect, it } from "vitest";

import { defaultSettings, parseSettings } from "../src/settings";

describe("network firewall preferences", () => {
  it("keeps broad website protection opt-in", () => {
    expect(defaultSettings().protectAllSites).toBe(false);
    expect(parseSettings({ protectAllSites: true }).protectAllSites).toBe(true);
    expect(parseSettings({ protectAllSites: "true" }).protectAllSites).toBe(
      false,
    );
  });

  it("keeps heuristic name and address detection opt-in by default", () => {
    const settings = defaultSettings();
    expect(settings.entities.NAME).toBe(false);
    expect(settings.entities.ADDRESS).toBe(false);
    expect(parseSettings({ entities: { NAME: true } }).entities).toMatchObject({
      NAME: true,
      ADDRESS: false,
    });
  });

  it("defaults to strict masking and accepts warn/audit choices", () => {
    expect(defaultSettings().networkMode).toBe("strict");
    expect(parseSettings({ networkMode: "warn" }).networkMode).toBe("warn");
    expect(parseSettings({ networkMode: "audit" }).networkMode).toBe("audit");
  });

  it("falls back to strict for invalid or missing stored values", () => {
    expect(parseSettings({ networkMode: "invalid" }).networkMode).toBe(
      "strict",
    );
    expect(parseSettings({}).networkMode).toBe("strict");
  });
});
