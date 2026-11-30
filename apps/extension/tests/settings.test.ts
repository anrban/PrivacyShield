import { describe, expect, it } from "vitest";

import { defaultSettings, parseSettings } from "../src/settings";

describe("network firewall preferences", () => {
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
