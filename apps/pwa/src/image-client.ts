import type {
  ImageBox,
  ImageRedactionPlan,
  ProcessingMode,
  ScanOptions,
} from "@privacyshield/core";
import type {
  ImageAssets,
  ImageProcessRequest,
  ImageWorkerMessage,
} from "../../extension/src/image-protocol";

export interface ImageRedactionJob {
  result: Promise<{ image: Blob; plan: ImageRedactionPlan }>;
  cancel(): void;
}

export function startImageRedaction(
  file: File,
  mode: ProcessingMode,
  scanOptions: ScanOptions,
  assets: ImageAssets,
  onProgress: (progress: {
    stage: "loading-model" | "detecting-faces" | "reading-text" | "masking";
    percent: number;
  }) => void,
  manualRegions: readonly ImageBox[] = [],
): ImageRedactionJob {
  const worker = new Worker(
    new URL("../../extension/src/image-worker.ts", import.meta.url),
    { type: "module" },
  );
  let settle:
    ((result: { image: Blob; plan: ImageRedactionPlan }) => void) | undefined;
  let fail: ((error: Error) => void) | undefined;
  let settled = false;

  const result = new Promise<{ image: Blob; plan: ImageRedactionPlan }>(
    (resolve, reject) => {
      settle = resolve;
      fail = reject;
    },
  );

  worker.addEventListener(
    "message",
    (event: MessageEvent<ImageWorkerMessage>) => {
      const message = event.data;
      if (message.type === "privacyShield:image:progress") {
        onProgress(message);
        return;
      }
      settled = true;
      worker.terminate();
      if (message.error) {
        fail?.(new Error(message.error));
        return;
      }
      if (!message.data || !message.plan) {
        fail?.(new Error("Image worker returned an incomplete result."));
        return;
      }
      settle?.({
        image: new Blob([message.data], { type: "image/png" }),
        plan: message.plan,
      });
    },
  );
  worker.addEventListener("error", () => {
    if (settled) return;
    settled = true;
    worker.terminate();
    fail?.(new Error("Image worker failed."));
  });

  void file
    .arrayBuffer()
    .then((data) => {
      const request: ImageProcessRequest = {
        type: "privacyShield:image:process",
        data,
        mimeType: file.type,
        mode,
        scanOptions,
        assets,
        manualRegions,
      };
      worker.postMessage(request, [data]);
    })
    .catch(() => {
      if (settled) return;
      settled = true;
      worker.terminate();
      fail?.(new Error("Image file could not be read."));
    });

  return {
    result,
    cancel() {
      if (settled) return;
      settled = true;
      worker.terminate();
      fail?.(new DOMException("Image processing cancelled.", "AbortError"));
    },
  };
}
