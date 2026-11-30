import type { DetectorInput } from "./common.js";
import { forMatches, makeFinding } from "./common.js";
import type { Finding } from "../types.js";

const IPV4 = /(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])/g;
const IPV6 =
  /(?<![A-F0-9:])(?:[A-F0-9]{0,4}:){2,7}[A-F0-9]{0,4}(?![A-F0-9:])/gi;

export function detectIp(input: DetectorInput) {
  const findings: Finding[] = [];
  const text = input.normalized.text;

  forMatches(text, IPV4, (match) => {
    if (!isValidIpv4(match[0])) return;
    findings.push(
      makeFinding(input, {
        type: "IP",
        start: match.index,
        end: match.index + match[0].length,
        confidence: 0.76,
        validator: "ipv4",
        severity: "low",
      }),
    );
  });

  forMatches(text, IPV6, (match) => {
    if (!isValidIpv6(match[0])) return;
    findings.push(
      makeFinding(input, {
        type: "IP",
        start: match.index,
        end: match.index + match[0].length,
        confidence: 0.76,
        validator: "ipv6",
        severity: "low",
      }),
    );
  });

  return findings;
}

function isValidIpv4(value: string): boolean {
  return value.split(".").every((part) => {
    const octet = Number(part);
    return octet >= 0 && octet <= 255;
  });
}

function isValidIpv6(value: string): boolean {
  if (value.includes("::")) {
    if (value.indexOf("::") !== value.lastIndexOf("::")) return false;
    const [left, right] = value.split("::");
    const groups = [
      ...left.split(":").filter(Boolean),
      ...right.split(":").filter(Boolean),
    ];
    return (
      groups.length < 8 &&
      groups.every((group) => group.length <= 4 && /^[A-F0-9]+$/i.test(group))
    );
  }

  const groups = value.split(":");
  return (
    groups.length === 8 &&
    groups.every(
      (group) =>
        group.length >= 1 && group.length <= 4 && /^[A-F0-9]+$/i.test(group),
    )
  );
}
