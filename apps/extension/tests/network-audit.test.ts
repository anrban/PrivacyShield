import { describe, expect, it } from "vitest";

import {
  NETWORK_AUDIT_LIMIT,
  parseNetworkAudit,
} from "../src/network-protocol";

describe("network audit metadata", () => {
  it("keeps a bounded metadata-only history and rejects extra fields", () => {
    const entries = Array.from(
      { length: NETWORK_AUDIT_LIMIT + 2 },
      (_, index) => ({
        id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
        timestamp: "2026-01-01T00:00:00.000Z",
        site: "chatgpt",
        method: "POST",
        mode: "strict",
        outcome: "masked",
        summary: { EMAIL: 1 },
        durationMs: 8,
      }),
    );
    entries[0] = {
      ...entries[0],
      body: "private.person@example.test",
    } as (typeof entries)[number];

    const result = parseNetworkAudit(entries);

    expect(result).toHaveLength(NETWORK_AUDIT_LIMIT);
    expect(result.at(-1)?.id).toBe(entries.at(-1)?.id);
    expect(JSON.stringify(result)).not.toContain("private.person@example.test");
  });
});
