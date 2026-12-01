/// <reference lib="webworker" />

import {
  createImageRedactionPlan,
  validateImageDimensions,
  type ImageBox,
  type OcrLine,
  type OcrWord,
} from "@privacyshield/core";
import { createWorker, OEM } from "tesseract.js";

import type {
  ImageProcessRequest,
  ImageProcessResponse,
} from "./image-protocol";

const scope = self as DedicatedWorkerGlobalScope;
const FACE_CONFIDENCE_THRESHOLD = 0.6;

scope.addEventListener("message", (event: MessageEvent<unknown>) => {
  if (!isProcessRequest(event.data)) return;
  void processImage(event.data);
});

async function processImage(request: ImageProcessRequest): Promise<void> {
  if (request.mode === "fast" && !request.manualRegions?.length) {
    postResult({ error: "FAST_TIER_UNSUPPORTED" });
    return;
  }

  let bitmap: ImageBitmap | undefined;
  let ocrWorker: Awaited<ReturnType<typeof createWorker>> | undefined;
  let failureStage: "image" | "face" | "ocr" | "mask" = "image";
  try {
    bitmap = await createImageBitmap(
      new Blob([request.data], { type: request.mimeType }),
    );
    validateImageDimensions(bitmap.width, bitmap.height);

    const faces: ImageBox[] = [];
    if (request.mode !== "fast") {
      progress("loading-model", 5);
      failureStage = "face";
      faces.push(...(await detectFaces(bitmap, request.assets.modelBasePath)));
    }

    const lines: OcrLine[] = [];
    if (request.mode === "deep") {
      failureStage = "ocr";
      progress("reading-text", 50);
      ocrWorker = await createWorker("eng", OEM.LSTM_ONLY, {
        workerPath: request.assets.tesseractWorkerPath,
        corePath: request.assets.tesseractCorePath,
        langPath: request.assets.tesseractLangPath,
        workerBlobURL: false,
        cacheMethod: "none",
        gzip: true,
        legacyCore: false,
        legacyLang: false,
        logger: (message) => {
          if (message.status === "recognizing text") {
            progress(
              "reading-text",
              Math.min(75, 50 + Math.round(message.progress * 25)),
            );
          }
        },
      });
      const { data } = await ocrWorker.recognize(
        await bitmapToCanvas(bitmap),
        {},
        { blocks: true },
      );
      lines.push(...extractOcrLines(data.blocks));
      await ocrWorker.terminate();
      ocrWorker = undefined;
    }

    const plan = createImageRedactionPlan(
      bitmap.width,
      bitmap.height,
      request.mode,
      faces,
      lines,
      request.scanOptions,
      request.manualRegions ?? [],
    );

    failureStage = "mask";
    progress("masking", 85);
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Image canvas is unavailable");
    context.drawImage(bitmap, 0, 0);
    context.fillStyle = "#000";
    for (const region of plan.regions) {
      context.fillRect(
        Math.floor(region.box.left),
        Math.floor(region.box.top),
        Math.ceil(region.box.width),
        Math.ceil(region.box.height),
      );
    }

    const blob = await canvas.convertToBlob({ type: "image/png" });
    const data = await blob.arrayBuffer();
    progress("masking", 100);
    const response: ImageProcessResponse = {
      type: "privacyShield:image:result",
      data,
      plan,
    };
    scope.postMessage(response, [data]);
  } catch {
    const error =
      failureStage === "face"
        ? "FACE_DETECTION_FAILED"
        : failureStage === "ocr"
          ? "OCR_FAILED"
          : "IMAGE_PROCESSING_FAILED";
    postResult({ error });
  } finally {
    await ocrWorker?.terminate().catch(() => undefined);
    bitmap?.close();
  }
}

async function detectFaces(
  bitmap: ImageBitmap,
  modelBasePath: string,
): Promise<ImageBox[]> {
  const { default: Human } = await import("@vladmandic/human");
  progress("loading-model", 10);
  const human = new Human({
    backend: "cpu",
    debug: false,
    cacheModels: false,
    modelBasePath,
    face: {
      enabled: true,
      detector: {
        modelPath: "blazeface.json",
        minConfidence: FACE_CONFIDENCE_THRESHOLD,
        maxDetected: 100,
      },
      mesh: { enabled: false },
      attention: { enabled: false },
      iris: { enabled: false },
      description: { enabled: false },
      emotion: { enabled: false },
      antispoof: { enabled: false },
      liveness: { enabled: false },
      gear: { enabled: false },
    },
    body: { enabled: false },
    hand: { enabled: false },
    object: { enabled: false },
  });
  progress("loading-model", 15);
  await human.load();
  progress("detecting-faces", 20);
  const result = await human.detect(bitmap);
  return result.face
    .filter((face) => face.boxScore >= FACE_CONFIDENCE_THRESHOLD)
    .map((face) => ({
      left: face.box[0],
      top: face.box[1],
      width: face.box[2],
      height: face.box[3],
    }));
}

async function bitmapToCanvas(bitmap: ImageBitmap): Promise<OffscreenCanvas> {
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Image canvas is unavailable");
  context.drawImage(bitmap, 0, 0);
  return canvas;
}

function extractOcrLines(blocks: Tesseract.Block[] | null): OcrLine[] {
  const lines: OcrLine[] = [];
  for (const block of blocks ?? []) {
    for (const paragraph of block.paragraphs) {
      for (const line of paragraph.lines) {
        const words: OcrWord[] = line.words.map((word) => ({
          text: word.text,
          confidence: word.confidence,
          box: {
            left: word.bbox.x0,
            top: word.bbox.y0,
            width: word.bbox.x1 - word.bbox.x0,
            height: word.bbox.y1 - word.bbox.y0,
          },
        }));
        lines.push({ words });
      }
    }
  }
  return lines;
}

function isProcessRequest(value: unknown): value is ImageProcessRequest {
  if (!isRecord(value)) return false;
  return (
    value.type === "privacyShield:image:process" &&
    value.data instanceof ArrayBuffer &&
    typeof value.mimeType === "string" &&
    (value.mode === "fast" ||
      value.mode === "balanced" ||
      value.mode === "deep") &&
    isRecord(value.assets) &&
    (value.manualRegions === undefined ||
      (Array.isArray(value.manualRegions) &&
        value.manualRegions.every(isImageBox)))
  );
}

function isImageBox(value: unknown): value is ImageBox {
  return (
    isRecord(value) &&
    typeof value.left === "number" &&
    Number.isFinite(value.left) &&
    typeof value.top === "number" &&
    Number.isFinite(value.top) &&
    typeof value.width === "number" &&
    Number.isFinite(value.width) &&
    typeof value.height === "number" &&
    Number.isFinite(value.height)
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function progress(
  stage: "loading-model" | "detecting-faces" | "reading-text" | "masking",
  percent: number,
): void {
  scope.postMessage({
    type: "privacyShield:image:progress",
    stage,
    percent,
  });
}

function postResult(result: Omit<ImageProcessResponse, "type">): void {
  scope.postMessage({ type: "privacyShield:image:result", ...result });
}
