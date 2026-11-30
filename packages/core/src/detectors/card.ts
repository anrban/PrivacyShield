import { luhnCheck } from "../validators/luhn.js";
import type { DetectorInput } from "./common.js";
import { makeFinding } from "./common.js";

function hasIssuerPrefix(digits: string): boolean {
  const prefix2 = Number(digits.slice(0, 2));
  const prefix3 = Number(digits.slice(0, 3));
  const prefix4 = Number(digits.slice(0, 4));
  const prefix6 = Number(digits.slice(0, 6));
  return (
    digits.startsWith("4") ||
    (prefix2 >= 51 && prefix2 <= 55) ||
    (prefix4 >= 2221 && prefix4 <= 2720) ||
    digits.startsWith("34") ||
    digits.startsWith("37") ||
    (prefix3 >= 300 && prefix3 <= 305) ||
    ["36", "38", "39"].some((prefix) => digits.startsWith(prefix)) ||
    digits.startsWith("60") ||
    (prefix4 >= 6521 && prefix4 <= 6522) ||
    (prefix6 >= 508500 && prefix6 <= 508999)
  );
}

export function detectCard(input: DetectorInput) {
  return input.digitSequences
    .filter(
      (sequence) =>
        sequence.digits.length >= 13 && sequence.digits.length <= 19,
    )
    .filter((sequence) => hasIssuerPrefix(sequence.digits))
    .map((sequence) => {
      const valid = luhnCheck(sequence.digits);
      const context = /card|credit|debit|visa|mastercard|rupay|amex/i.test(
        input.normalized.text.slice(
          Math.max(0, sequence.start - 40),
          Math.min(input.normalized.text.length, sequence.end + 40),
        ),
      );
      return makeFinding(input, {
        type: "CARD",
        start: sequence.start,
        end: sequence.end,
        confidence: 0.56 + (valid ? 0.37 : -0.34) + (context ? 0.48 : 0),
        validator: "luhn",
        severity: "high",
      });
    });
}
