import { verhoeffCheck } from "../validators/verhoeff.js";
import type { DetectorInput } from "./common.js";
import { findContext, makeFinding } from "./common.js";

export function detectAadhaar(input: DetectorInput) {
  const text = input.normalized.text;
  return input.digitSequences
    .filter((sequence) => sequence.digits.length === 12)
    .filter((sequence) => text[sequence.start - 1] !== "+")
    .map((sequence) => {
      const context = findContext(text, sequence.start, sequence.end, [
        "aadhaar",
        "aadhar",
        "adhar",
        "uidai",
        "uid",
      ]);
      const valid = sequence.digits[0] >= "2" && verhoeffCheck(sequence.digits);
      return makeFinding(input, {
        type: "AADHAAR",
        start: sequence.start,
        end: sequence.end,
        confidence: 0.56 + (valid ? 0.37 : -0.34) + (context ? 0.48 : 0),
        validator: "verhoeff",
        severity: "high",
      });
    });
}
