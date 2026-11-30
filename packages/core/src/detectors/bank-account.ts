import type { DetectorInput } from "./common.js";
import { findContext, makeFinding } from "./common.js";

const CONTEXT = ["account", "a/c", "acct"];

export function detectBankAccount(input: DetectorInput) {
  const text = input.normalized.text;
  return input.digitSequences
    .filter(
      (sequence) => sequence.digits.length >= 9 && sequence.digits.length <= 18,
    )
    .filter((sequence) =>
      findContext(text, sequence.start, sequence.end, CONTEXT),
    )
    .map((sequence) =>
      makeFinding(input, {
        type: "BANK_ACCOUNT",
        start: sequence.start,
        end: sequence.end,
        confidence: 0.86,
        validator: "context-pattern",
        severity: "high",
      }),
    );
}
