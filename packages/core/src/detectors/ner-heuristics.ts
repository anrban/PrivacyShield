import type { Finding } from "../types.js";
import type { DetectorInput } from "./common.js";
import { forMatches, makeFinding } from "./common.js";

const NAME_PATTERN =
  /\b(?:full[ \t]+name|first[ \t]+name|last[ \t]+name|contact[ \t]+name|name|recipient|patient|employee)[ \t]*[:=-][ \t]*((?:\p{L}[\p{L}\p{M}'’.-]{1,30})(?:[ \t]+\p{L}[\p{L}\p{M}'’.-]{1,30}){0,3})/giu;
const ADDRESS_FIELD_PATTERN =
  /\b(?:home|mailing|residential|street)?\s*address\s*[:=-]\s*([^\r\n;]{5,120})/giu;
const STREET_PATTERN =
  /\b(?:street|st|road|rd|avenue|ave|lane|ln|drive|dr|boulevard|blvd|court|ct|way|place|pl|highway|hwy)\b/i;
const HOUSE_NUMBER_PATTERN = /\b\d{1,6}[A-Za-z]?\b/;

export function detectNamesAndAddresses(input: DetectorInput): Finding[] {
  const findings: Finding[] = [];
  const text = input.normalized.text;

  forMatches(text, NAME_PATTERN, (match) => {
    const value = match[1];
    if (!value || !/^\p{Lu}/u.test(value)) return;
    const start = match.index + match[0].lastIndexOf(value);
    findings.push(
      makeFinding(input, {
        type: "NAME",
        start,
        end: start + value.length,
        confidence: 0.82,
        validator: "local-context-heuristic",
        severity: "medium",
      }),
    );
  });

  forMatches(text, ADDRESS_FIELD_PATTERN, (match) => {
    const value = match[1]?.trim();
    if (
      !value ||
      !HOUSE_NUMBER_PATTERN.test(value) ||
      !STREET_PATTERN.test(value)
    ) {
      return;
    }
    const valueOffset = match[0].indexOf(match[1] ?? "");
    const leadingWhitespace = match[1]?.length - value.length;
    const start = match.index + valueOffset + (leadingWhitespace ?? 0);
    findings.push(
      makeFinding(input, {
        type: "ADDRESS",
        start,
        end: start + value.length,
        confidence: 0.86,
        validator: "local-context-heuristic",
        severity: "high",
      }),
    );
  });

  return findings;
}
