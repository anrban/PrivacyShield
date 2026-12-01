import { describe, expect, it, vi } from "vitest";

import { inspectNetworkBody } from "../src/network-policy";
import { scan } from "@privacyshield/core";

const body = JSON.stringify({ email: "private.person@example.test" });
const options = { enabledEntities: ["EMAIL"] as const };
const find = (text: string) => Promise.resolve(scan(text, options));

describe("outgoing network inspection policy", () => {
  it("masks findings in strict mode without retaining the original value", async () => {
    const result = await inspectNetworkBody(
      body,
      "strict",
      "full",
      options,
      find,
    );

    expect(result.outcome).toBe("masked");
    expect(result.body).not.toContain("private.person@example.test");
    expect(result.summary).toEqual({ EMAIL: 1 });
    expect(JSON.stringify({ ...result, body: undefined })).not.toContain(
      "private.person@example.test",
    );
  });

  it("allows a cold-start scan to finish before applying the default timeout", async () => {
    vi.useFakeTimers();
    try {
      const delayedScan = inspectNetworkBody(
        body,
        "strict",
        "full",
        options,
        () =>
          new Promise((resolve) => {
            setTimeout(() => resolve(scan(body, options)), 500);
          }),
      );

      await vi.advanceTimersByTimeAsync(500);
      const result = await delayedScan;

      expect(result.outcome).toBe("masked");
      expect(result.body).not.toContain("private.person@example.test");
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ["warn", "warned"],
    ["audit", "audited"],
  ] as const)("allows unchanged bodies in %s mode", async (mode, outcome) => {
    const result = await inspectNetworkBody(
      body,
      mode,
      "partial",
      options,
      find,
    );

    expect(result.outcome).toBe(outcome);
    expect(result.body).toBeUndefined();
    expect(result.summary).toEqual({ EMAIL: 1 });
  });

  it("fails open when local scanning rejects or exceeds its deadline", async () => {
    const rejected = await inspectNetworkBody(
      body,
      "strict",
      "full",
      options,
      () => Promise.reject(new Error("worker unavailable")),
    );
    const timedOut = await inspectNetworkBody(
      body,
      "strict",
      "full",
      options,
      () => new Promise(() => undefined),
      1,
    );

    expect(rejected).toMatchObject({
      outcome: "failed-open",
      reason: "scan-error",
    });
    expect(timedOut).toMatchObject({
      outcome: "failed-open",
      reason: "timeout",
    });
  });

  it("skips oversized bodies without invoking the scanner", async () => {
    const scanner = vi.fn(find);
    const result = await inspectNetworkBody(
      "x".repeat(64 * 1024 + 1),
      "strict",
      "full",
      options,
      scanner,
    );

    expect(result).toMatchObject({
      outcome: "failed-open",
      reason: "body-too-large",
    });
    expect(scanner).not.toHaveBeenCalled();
  });
});
