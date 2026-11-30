import type {
  ImageRedactionPlan,
  ProcessingMode,
  ScanOptions,
} from "@privacyshield/core";

import type {
  ImageAssets,
  ImageProgress,
  ImageProcessResponse,
} from "./image-protocol";

export interface ImageRedactionResult {
  image: Blob;
  plan: ImageRedactionPlan;
}

export interface ImageRedactionJob {
  result: Promise<ImageRedactionResult>;
  cancel(): void;
}

export function startImageRedaction(
  file: File,
  mode: ProcessingMode,
  scanOptions: ScanOptions,
  assets: ImageAssets,
  onProgress: (progress: ImageProgress) => void,
): ImageRedactionJob {
  const worker = new Worker(new URL("./image-worker.ts", import.meta.url), {
    type: "module",
  });
  let settled = false;
  let rejectResult: ((error: Error) => void) | undefined;

  const result = new Promise<ImageRedactionResult>((resolve, reject) => {
    rejectResult = reject;
    const cleanup = (): void => {
      worker.terminate();
    };
    const fail = (): void => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error("Local image processing failed"));
    };

    worker.addEventListener("message", (event: MessageEvent<unknown>) => {
      if (isProgress(event.data)) {
        onProgress(event.data);
        return;
      }
      if (!isResponse(event.data)) return;
      settled = true;
      cleanup();
      if (event.data.error || !event.data.data || !event.data.plan) {
        reject(
          new Error(
            event.data.error === "FAST_TIER_UNSUPPORTED"
              ? "Fast mode does not run image detection."
              : event.data.error === "FACE_DETECTION_FAILED"
                ? "Local face detection failed."
                : event.data.error === "OCR_FAILED"
                  ? "Local OCR failed."
                  : "Local image processing failed.",
          ),
        );
        return;
      }
      resolve({
        image: new Blob([event.data.data], { type: "image/png" }),
        plan: event.data.plan,
      });
    });

    worker.addEventListener("error", fail, { once: true });
    worker.addEventListener("messageerror", fail, { once: true });

    void file.arrayBuffer().then((data) => {
      if (settled) return;
      worker.postMessage(
        {
          type: "privacyShield:image:process",
          data,
          mimeType: file.type,
          mode,
          scanOptions,
          assets,
        },
        [data],
      );
    }, fail);
  });

  return {
    result,
    cancel() {
      if (settled) return;
      settled = true;
      worker.terminate();
      rejectResult?.(new Error("Image processing cancelled"));
    },
  };
}

function isProgress(value: unknown): value is ImageProgress {
  if (!isRecord(value) || value.type !== "privacyShield:image:progress") {
    return false;
  }
  return (
    (value.stage === "loading-model" ||
      value.stage === "detecting-faces" ||
      value.stage === "reading-text" ||
      value.stage === "masking") &&
    typeof value.percent === "number"
  );
}

function isResponse(value: unknown): value is ImageProcessResponse {
  return isRecord(value) && value.type === "privacyShield:image:result";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
