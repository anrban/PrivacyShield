import { scan } from "./engine.js";
import type { EntityType, ProcessingMode, ScanOptions } from "./types.js";

export interface ImageBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface OcrWord {
  text: string;
  box: ImageBox;
  confidence: number;
}

export interface OcrLine {
  words: readonly OcrWord[];
}

export interface ImageRegion {
  kind: "face" | "sensitive-text" | "manual";
  box: ImageBox;
}

export interface ImageRedactionPlan {
  regions: ImageRegion[];
  faceCount: number;
  sensitiveTextCount: number;
  summary: Partial<Record<EntityType, number>>;
}

const MAX_IMAGE_DIMENSION = 20_000;
const MAX_IMAGE_PIXELS = 40_000_000;

export function validateImageDimensions(width: number, height: number): void {
  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width < 1 ||
    height < 1 ||
    width > MAX_IMAGE_DIMENSION ||
    height > MAX_IMAGE_DIMENSION ||
    width * height > MAX_IMAGE_PIXELS
  ) {
    throw new RangeError("Image dimensions exceed the local processing limit");
  }
}

export function createImageRedactionPlan(
  width: number,
  height: number,
  mode: ProcessingMode,
  faces: readonly ImageBox[],
  lines: readonly OcrLine[],
  options: ScanOptions = {},
  manualBoxes: readonly ImageBox[] = [],
): ImageRedactionPlan {
  validateImageDimensions(width, height);

  const manualRegions = manualBoxes
    .map((box) => clipManualBox(box, width, height))
    .filter((box): box is ImageBox => box !== undefined)
    .map((box): ImageRegion => ({ kind: "manual", box }));

  if (mode === "fast") {
    return {
      regions: manualRegions,
      faceCount: 0,
      sensitiveTextCount: 0,
      summary: {},
    };
  }

  const faceRegions = faces
    .map((box) => expandAndClip(box, width, height, 0.2))
    .filter(isUsableBox)
    .map((box): ImageRegion => ({ kind: "face", box }));

  if (mode !== "deep") {
    return {
      regions: [...faceRegions, ...manualRegions],
      faceCount: faceRegions.length,
      sensitiveTextCount: 0,
      summary: {},
    };
  }

  const summary: Partial<Record<EntityType, number>> = {};
  const textRegions: ImageRegion[] = [];
  let sensitiveTextCount = 0;

  for (const line of lines) {
    const words = line.words.filter(
      (word) =>
        word.text.length > 0 &&
        Number.isFinite(word.confidence) &&
        word.confidence >= 30 &&
        isUsableBox(word.box),
    );
    if (words.length === 0) continue;

    let text = "";
    const spans: Array<{ start: number; end: number; box: ImageBox }> = [];
    for (const word of words) {
      const previous = text.at(-1) ?? "";
      const next = word.text[0] ?? "";
      if (previous && /[a-z\d]/i.test(previous) && /[a-z\d]/i.test(next)) {
        text += " ";
      }
      const start = text.length;
      text += word.text;
      spans.push({ start, end: text.length, box: word.box });
    }

    for (const finding of scan(text, options)) {
      const matchedWords = spans.filter(
        (span) => span.start < finding.end && span.end > finding.start,
      );
      if (matchedWords.length === 0) continue;

      const box = unionBoxes(matchedWords.map((word) => word.box));
      const expanded = expandAndClip(box, width, height, 0.15);
      if (!isUsableBox(expanded)) continue;

      textRegions.push({ kind: "sensitive-text", box: expanded });
      summary[finding.type] = (summary[finding.type] ?? 0) + 1;
      sensitiveTextCount += 1;
    }
  }

  return {
    regions: [...faceRegions, ...textRegions, ...manualRegions],
    faceCount: faceRegions.length,
    sensitiveTextCount,
    summary,
  };
}

function clipManualBox(
  box: ImageBox,
  width: number,
  height: number,
): ImageBox | undefined {
  if (!isUsableBox(box)) return undefined;
  const left = Math.max(0, Math.min(width, box.left));
  const top = Math.max(0, Math.min(height, box.top));
  const right = Math.max(0, Math.min(width, box.left + box.width));
  const bottom = Math.max(0, Math.min(height, box.top + box.height));
  const clipped = {
    left,
    top,
    width: right - left,
    height: bottom - top,
  };
  return isUsableBox(clipped) ? clipped : undefined;
}

function isUsableBox(box: ImageBox): boolean {
  return (
    Number.isFinite(box.left) &&
    Number.isFinite(box.top) &&
    Number.isFinite(box.width) &&
    Number.isFinite(box.height) &&
    box.width > 0 &&
    box.height > 0
  );
}

function expandAndClip(
  box: ImageBox,
  width: number,
  height: number,
  paddingRatio: number,
): ImageBox {
  if (!isUsableBox(box)) {
    return { left: 0, top: 0, width: 0, height: 0 };
  }
  const padX = box.width * paddingRatio;
  const padY = box.height * paddingRatio;
  const left = Math.max(0, box.left - padX);
  const top = Math.max(0, box.top - padY);
  const right = Math.min(width, box.left + box.width + padX);
  const bottom = Math.min(height, box.top + box.height + padY);
  return {
    left,
    top,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top),
  };
}

function unionBoxes(boxes: readonly ImageBox[]): ImageBox {
  const left = Math.min(...boxes.map((box) => box.left));
  const top = Math.min(...boxes.map((box) => box.top));
  const right = Math.max(...boxes.map((box) => box.left + box.width));
  const bottom = Math.max(...boxes.map((box) => box.top + box.height));
  return { left, top, width: right - left, height: bottom - top };
}
