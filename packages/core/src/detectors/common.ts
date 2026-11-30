import type { EntityType, Finding, Severity } from "../types.js";

const DIGIT_ZEROES = [
  0x0030, 0x0660, 0x06f0, 0x07c0, 0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0b66,
  0x0be6, 0x0c66, 0x0ce6, 0x0d66, 0x0de6, 0x0e50, 0x0ed0, 0x0f20, 0x1040,
  0x1090, 0x17e0, 0x1810, 0x1946, 0x19d0, 0x1a80, 0x1a90, 0x1b50, 0x1bb0,
  0x1c40, 0x1c50, 0xa620, 0xa8d0, 0xa900, 0xa9d0, 0xa9f0, 0xaa50, 0xabf0,
  0xff10, 0x104a0, 0x10d30, 0x11066, 0x110f0, 0x11136, 0x111d0, 0x112f0,
  0x11450, 0x114d0, 0x11650, 0x116c0, 0x11730, 0x118e0, 0x11950, 0x11c50,
  0x11d50, 0x11da0, 0x16a60, 0x16ac0, 0x16b50, 0x1d7ce, 0x1d7d8, 0x1d7e2,
  0x1d7ec, 0x1d7f6, 0x1e140, 0x1e2f0, 0x1e950, 0x1fbf0,
];
const DIGIT_VALUES = new Map<number, string>(
  DIGIT_ZEROES.flatMap((zero) =>
    Array.from(
      { length: 10 },
      (_, digit) => [zero + digit, String(digit)] as const,
    ),
  ),
);

export interface NormalizedText {
  text: string;
  originalStart: number[];
  originalEnd: number[];
}

export interface DigitSequence {
  start: number;
  end: number;
  digits: string;
}

export interface DetectorInput {
  normalized: NormalizedText;
  digitSequences: DigitSequence[];
}

export function normalizeDigits(value: string): string {
  let result = "";
  for (const character of value) {
    result += asciiDigit(character.codePointAt(0)!) ?? character;
  }
  return result;
}

export function normalizeText(value: string): NormalizedText {
  let text = "";
  const originalStart: number[] = [];
  const originalEnd: number[] = [];
  let offset = 0;

  for (const character of value) {
    const end = offset + character.length;
    const replacement = asciiDigit(character.codePointAt(0)!) ?? character;
    text += replacement;
    for (let index = 0; index < replacement.length; index += 1) {
      originalStart.push(offset);
      originalEnd.push(end);
    }
    offset = end;
  }

  return { text, originalStart, originalEnd };
}

function asciiDigit(codePoint: number): string | undefined {
  return DIGIT_VALUES.get(codePoint);
}

export function findDigitSequences(text: string): DigitSequence[] {
  const sequences: DigitSequence[] = [];

  for (let index = 0; index < text.length;) {
    if (!isDigit(text[index])) {
      index += 1;
      continue;
    }

    const start = index;
    let digits = "";
    let digitCount = 0;
    while (index < text.length) {
      if (isDigit(text[index])) {
        if (digitCount <= 19) digits += text[index];
        digitCount += 1;
        index += 1;
        continue;
      }

      if (
        (text[index] === " " || text[index] === "." || text[index] === "-") &&
        isDigit(text[index + 1])
      ) {
        index += 1;
        continue;
      }
      break;
    }

    const previous = text[start - 1] ?? "";
    const last = text[index - 1] ?? "";
    if (
      digitCount > 0 &&
      digitCount <= 19 &&
      !isWordCharacter(previous) &&
      !isWordCharacter(text[index] ?? "") &&
      !(
        (previous === " " || previous === "." || previous === "-") &&
        isDigit(text[start - 2] ?? "")
      ) &&
      !(
        (last === " " || last === "." || last === "-") &&
        isDigit(text[index] ?? "")
      )
    ) {
      sequences.push({ start, end: index, digits });
    }
  }

  return sequences;
}

export function findContext(
  text: string,
  start: number,
  end: number,
  keywords: readonly string[],
): boolean {
  const before = text.slice(Math.max(0, start - 40), start).toLowerCase();
  const after = text.slice(end, Math.min(text.length, end + 40)).toLowerCase();
  return keywords.some(
    (keyword) => before.includes(keyword) || after.includes(keyword),
  );
}

export function makeFinding(
  input: DetectorInput,
  details: {
    type: EntityType;
    start: number;
    end: number;
    confidence: number;
    validator: string;
    severity: Severity;
  },
): Finding {
  const start = input.normalized.originalStart[details.start];
  const end = input.normalized.originalEnd[details.end - 1];
  return {
    ...details,
    start,
    end,
    confidence: Math.max(0, Math.min(1, details.confidence)),
  };
}

export function forMatches(
  text: string,
  pattern: RegExp,
  callback: (match: RegExpExecArray) => void,
): void {
  pattern.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    callback(match);
    if (match[0].length === 0) pattern.lastIndex += 1;
  }
}

function isDigit(character: string): boolean {
  return character >= "0" && character <= "9";
}

function isWordCharacter(character: string): boolean {
  return /[A-Za-z0-9_]/.test(character);
}
