import { describe, expect, it } from "vitest";
import { buildAuditCsv } from "../src/audit-export";

describe("PWA audit export", () => {
  it("includes image summary counts without inventing text offsets or values", () => {
    const csv = buildAuditCsv([
      {
        id: "00000000-0000-4000-8000-000000000001",
        timestamp: "2026-01-01T00:00:00.000Z",
        source: "image",
        mode: "deep",
        summary: { EMAIL: 2, PHONE: 1 },
        items: [],
        durationMs: 42,
        networkCallsMade: 0,
      },
    ]);

    expect(csv).toContain("EMAIL,2,,,,,,,42,0");
    expect(csv).toContain("PHONE,1,,,,,,,42,0");
    expect(csv).not.toContain("private.person@example.test");
  });

  it("escapes metadata values in CSV cells", () => {
    const csv = buildAuditCsv([
      {
        id: "id",
        timestamp: '2026-01-01,"local"',
        source: "text",
        mode: "fast",
        summary: {},
        items: [],
        durationMs: 1,
        networkCallsMade: 0,
      },
    ]);

    expect(csv).toContain('"2026-01-01,""local"""');
  });
});
