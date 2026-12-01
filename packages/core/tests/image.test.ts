import { describe, expect, it } from "vitest";

import {
  createImageRedactionPlan,
  validateImageDimensions,
  type ImageBox,
  type OcrLine,
} from "../src/index.js";

const face: ImageBox = { left: 80, top: 20, width: 30, height: 40 };
const emailWords: OcrLine = {
  words: [
    {
      text: "test",
      box: { left: 10, top: 10, width: 20, height: 10 },
      confidence: 90,
    },
    {
      text: "@",
      box: { left: 30, top: 10, width: 5, height: 10 },
      confidence: 90,
    },
    {
      text: "example.com",
      box: { left: 35, top: 10, width: 55, height: 10 },
      confidence: 90,
    },
  ],
};

describe("image redaction planning", () => {
  it("keeps image detection disabled in fast mode", () => {
    const plan = createImageRedactionPlan(
      120,
      80,
      "fast",
      [face],
      [emailWords],
    );

    expect(plan).toEqual({
      regions: [],
      faceCount: 0,
      sensitiveTextCount: 0,
      summary: {},
    });
  });

  it("masks faces in balanced mode without running OCR", () => {
    const plan = createImageRedactionPlan(
      120,
      80,
      "balanced",
      [face],
      [emailWords],
    );

    expect(plan.faceCount).toBe(1);
    expect(plan.sensitiveTextCount).toBe(0);
    expect(plan.regions).toEqual([
      {
        kind: "face",
        box: { left: 74, top: 12, width: 42, height: 56 },
      },
    ]);
  });

  it("masks a manually selected and clipped document area in fast mode", () => {
    const plan = createImageRedactionPlan(120, 80, "fast", [], [], {}, [
      { left: -5, top: 10, width: 20, height: 30 },
    ]);

    expect(plan).toEqual({
      regions: [
        {
          kind: "manual",
          box: { left: 0, top: 10, width: 15, height: 30 },
        },
      ],
      faceCount: 0,
      sensitiveTextCount: 0,
      summary: {},
    });
  });

  it("maps a split OCR email to one padded image region without returning its text", () => {
    const plan = createImageRedactionPlan(120, 80, "deep", [], [emailWords], {
      enabledEntities: ["EMAIL"],
    });

    expect(plan.sensitiveTextCount).toBe(1);
    expect(plan.summary).toEqual({ EMAIL: 1 });
    expect(plan.regions).toEqual([
      {
        kind: "sensitive-text",
        box: { left: 0, top: 8.5, width: 102, height: 13 },
      },
    ]);
    expect(JSON.stringify(plan)).not.toContain("test@example.com");
    expect(JSON.stringify(plan)).not.toContain("example.com");
  });

  it("does not redact low-confidence OCR or near-miss values", () => {
    const lowConfidence: OcrLine = {
      words: emailWords.words.map((word) => ({ ...word, confidence: 20 })),
    };
    const nearMiss: OcrLine = {
      words: [
        {
          text: "not-an-email",
          box: { left: 10, top: 10, width: 60, height: 10 },
          confidence: 90,
        },
      ],
    };

    expect(
      createImageRedactionPlan(120, 80, "deep", [], [lowConfidence]).regions,
    ).toEqual([]);
    expect(
      createImageRedactionPlan(120, 80, "deep", [], [nearMiss]).regions,
    ).toEqual([]);
  });

  it("rejects images outside configured processing limits", () => {
    expect(() => validateImageDimensions(0, 100)).toThrow(RangeError);
    expect(() => validateImageDimensions(10_000, 10_000)).toThrow(RangeError);
    expect(() => validateImageDimensions(Number.NaN, 10)).toThrow(RangeError);
  });
});
