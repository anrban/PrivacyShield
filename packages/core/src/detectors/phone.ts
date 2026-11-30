import type { DetectorInput } from "./common.js";
import { makeFinding } from "./common.js";
import type { Finding } from "../types.js";

export function detectPhone(input: DetectorInput) {
  const text = input.normalized.text;
  const findings: Finding[] = [];

  for (const sequence of input.digitSequences) {
    const { digits, start, end } = sequence;
    const prefix = text.slice(Math.max(0, start - 4), start);
    let isPhone = digits.length === 10 && /^[6-9]/.test(digits);
    if (digits.length === 11 && digits[0] === "0") {
      isPhone = /^[6-9]/.test(digits.slice(1));
    }
    if (
      digits.length === 12 &&
      digits.startsWith("91") &&
      /^[6-9]/.test(digits.slice(2)) &&
      prefix.includes("+")
    ) {
      isPhone = true;
    }
    if (digits.length >= 8 && digits.length <= 15 && prefix.includes("+")) {
      isPhone = true;
    }

    if (!isPhone) continue;
    findings.push(
      makeFinding(input, {
        type: "PHONE",
        start,
        end,
        confidence: 0.82,
        validator: "phone-pattern",
        severity: "high",
      }),
    );
  }

  return findings;
}
