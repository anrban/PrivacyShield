import { describe, expect, it } from "vitest";

import { handleScanMessage } from "../src/scan-message";
import { SCAN_REQUEST_TYPE } from "../src/scan-protocol";

describe("local extension scan messaging", () => {
  it("returns findings for a valid local scan request without echoing its text", () => {
    const response = handleScanMessage({
      type: SCAN_REQUEST_TYPE,
      requestId: 7,
      text: "Contact test@example.com",
      options: { enabledEntities: ["EMAIL"] },
    });

    expect(response?.findings).toEqual(
      expect.arrayContaining([expect.objectContaining({ type: "EMAIL" })]),
    );
    expect(response).toEqual(
      expect.objectContaining({ requestId: 7, findings: expect.any(Array) }),
    );
    expect(response).not.toHaveProperty("text");
  });

  it("supports opt-in contextual name detection in worker scans", () => {
    const response = handleScanMessage({
      type: SCAN_REQUEST_TYPE,
      requestId: 8,
      text: "Name: Ada Lovelace",
      options: { enabledEntities: ["NAME"] },
    });

    expect(response?.findings).toEqual([
      expect.objectContaining({ type: "NAME", start: 6, end: 18 }),
    ]);
  });

  it("ignores malformed or unrelated messages", () => {
    expect(handleScanMessage({ type: "unrelated" })).toBeUndefined();
    expect(
      handleScanMessage({
        type: SCAN_REQUEST_TYPE,
        requestId: 1,
        text: "Contact test@example.com",
        options: { threshold: 2 },
      }),
    ).toBeUndefined();
  });
});
