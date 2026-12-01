import type {
  ImageBox,
  ImageRedactionPlan,
  ProcessingMode,
  ScanOptions,
} from "@privacyshield/core";

export type ImageProgressStage =
  "loading-model" | "detecting-faces" | "reading-text" | "masking";

export interface ImageAssets {
  modelBasePath: string;
  tesseractWorkerPath: string;
  tesseractCorePath: string;
  tesseractLangPath: string;
}

export interface ImageProcessRequest {
  type: "privacyShield:image:process";
  data: ArrayBuffer;
  mimeType: string;
  mode: ProcessingMode;
  scanOptions: ScanOptions;
  assets: ImageAssets;
  manualRegions?: readonly ImageBox[];
}

export interface ImageProcessResponse {
  type: "privacyShield:image:result";
  data?: ArrayBuffer;
  plan?: ImageRedactionPlan;
  error?:
    | "FAST_TIER_UNSUPPORTED"
    | "FACE_DETECTION_FAILED"
    | "OCR_FAILED"
    | "IMAGE_PROCESSING_FAILED";
}

export interface ImageProgress {
  type: "privacyShield:image:progress";
  stage: ImageProgressStage;
  percent: number;
}

export type ImageWorkerMessage = ImageProcessResponse | ImageProgress;
