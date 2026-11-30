import type { DetectorInput } from "./common.js";
import { findContext, forMatches, makeFinding } from "./common.js";
import type { Finding } from "../types.js";

const DATE =
  /\b(?:0?[1-9]|[12]\d|3[01])[./-](?:0?[1-9]|1[0-2])[./-](?:19|20)\d{2}\b|\b(?:19|20)\d{2}[./-](?:0?[1-9]|1[0-2])[./-](?:0?[1-9]|[12]\d|3[01])\b/g;
const CONTEXT = ["dob", "date of birth", "born"];

export function detectDob(input: DetectorInput) {
  const findings: Finding[] = [];
  forMatches(input.normalized.text, DATE, (match) => {
    if (!isRealDate(match[0])) return;
    if (
      !findContext(
        input.normalized.text,
        match.index,
        match.index + match[0].length,
        CONTEXT,
      )
    ) {
      return;
    }
    findings.push(
      makeFinding(input, {
        type: "DOB",
        start: match.index,
        end: match.index + match[0].length,
        confidence: 0.86,
        validator: "date-pattern-context",
        severity: "high",
      }),
    );
  });
  return findings;
}

function isRealDate(value: string): boolean {
  const parts = value.split(/[./-]/).map(Number);
  const [year, month, day] =
    parts[0] > 31
      ? [parts[0], parts[1], parts[2]]
      : [parts[2], parts[1], parts[0]];
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}
