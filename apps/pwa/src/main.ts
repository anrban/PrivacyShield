import {
  buildAuditRecord,
  detectTier,
  redact,
  version as coreVersion,
  type AuditRecord,
  type MaskStyle,
  type ProcessingMode,
} from "@privacyshield/core";
import { startImageRedaction, type ImageRedactionJob } from "./image-client";
import { buildAuditCsv } from "./audit-export";

const byId = <T extends HTMLElement>(id: string): T => {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing PWA element: ${id}`);
  return element as T;
};

byId("version").textContent = coreVersion;
byId("version-footer").textContent = coreVersion;

const modeSelect = byId<HTMLSelectElement>("mode");
const maskStyleSelect = byId<HTMLSelectElement>("mask-style");
const tierDescription = byId("tier-description");
const status = byId("status");
const inputText = byId<HTMLTextAreaElement>("input-text");
const outputText = byId<HTMLTextAreaElement>("output-text");
const textStatus = byId("text-status");
const redactTextButton = byId<HTMLButtonElement>("redact-text");
const copyTextButton = byId<HTMLButtonElement>("copy-text");
const clearTextButton = byId<HTMLButtonElement>("clear-text");
const imageInput = byId<HTMLInputElement>("image-file");
const imageName = byId("image-name");
const processImageButton = byId<HTMLButtonElement>("process-image");
const cancelImageButton = byId<HTMLButtonElement>("cancel-image");
const imageStatus = byId("image-status");
const imagePreview = byId<HTMLImageElement>("image-preview");
const downloadImage = byId<HTMLAnchorElement>("download-image");
const auditCount = byId("audit-count");
const auditList = byId<HTMLUListElement>("audit-list");
const exportJsonButton = byId<HTMLButtonElement>("export-json");
const exportCsvButton = byId<HTMLButtonElement>("export-csv");
const clearAuditButton = byId<HTMLButtonElement>("clear-audit");
const offlineStatus = byId("offline-status");

const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_SHARE_TEXT_LENGTH = 1_000_000;
const audits: AuditRecord[] = [];
let selectedImage: File | undefined;
let imageJob: ImageRedactionJob | undefined;
let imageObjectUrl: string | undefined;

function setStatus(message: string): void {
  status.textContent = message;
}

function processingMode(): ProcessingMode {
  const selected = modeSelect.value;
  if (selected !== "auto") return selected as ProcessingMode;
  const connection = Reflect.get(navigator, "connection") as
    { saveData?: boolean } | undefined;
  const memory = Reflect.get(navigator, "deviceMemory");
  return detectTier({
    hardwareConcurrency: navigator.hardwareConcurrency,
    deviceMemory: typeof memory === "number" ? memory : undefined,
    hasWebGPU: Reflect.has(navigator, "gpu"),
    saveData: connection?.saveData === true,
  }).tier;
}

function maskStyle(): MaskStyle {
  return maskStyleSelect.value as MaskStyle;
}

function summaryText(summary: Partial<Record<string, number>>): string {
  const values = Object.entries(summary).map(
    ([type, count]) => `${type} × ${count}`,
  );
  return values.length ? values.join(", ") : "No sensitive content detected";
}

function appendAudit(record: AuditRecord): void {
  audits.push(record);
  if (audits.length > 100) audits.shift();
  renderAudits();
}

function renderAudits(): void {
  auditList.replaceChildren();
  auditCount.textContent = audits.length
    ? `${audits.length} scan(s) in this session.`
    : "No scans in this session.";
  for (const record of [...audits].reverse()) {
    const item = document.createElement("li");
    const source = record.source === "image" ? "Image" : "Text";
    item.textContent = `${source} · ${record.mode} · ${summaryText(record.summary)} · ${record.durationMs} ms`;
    auditList.append(item);
  }
  const hasAudits = audits.length > 0;
  exportJsonButton.disabled = !hasAudits;
  exportCsvButton.disabled = !hasAudits;
  clearAuditButton.disabled = !hasAudits;
}

redactTextButton.addEventListener("click", async () => {
  const source = inputText.value;
  if (!source.trim()) {
    textStatus.textContent = "Enter text to scan.";
    return;
  }

  redactTextButton.disabled = true;
  textStatus.textContent = "Scanning locally…";
  try {
    const mode = processingMode();
    const result = await redact(source, {
      maskStyle: maskStyle(),
      mode,
      source: "text",
    });
    outputText.value = result.sanitized;
    copyTextButton.disabled = false;
    appendAudit(result.audit);
    textStatus.textContent = `${result.findings.length} finding(s): ${summaryText(result.audit.summary)}.`;
  } catch {
    outputText.value = "";
    copyTextButton.disabled = true;
    textStatus.textContent =
      "Local scanning failed. The original text was not sent anywhere.";
  } finally {
    redactTextButton.disabled = false;
  }
});

copyTextButton.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(outputText.value);
    textStatus.textContent = "Redacted text copied.";
  } catch {
    textStatus.textContent =
      "Clipboard access failed; copy the result manually.";
  }
});

clearTextButton.addEventListener("click", () => {
  inputText.value = "";
  outputText.value = "";
  copyTextButton.disabled = true;
  textStatus.textContent = "";
});

imageInput.addEventListener("change", () => {
  clearImageResult();
  selectedImage = imageInput.files?.[0];
  imageName.textContent = selectedImage?.name ?? "No image selected.";
  imageStatus.textContent = "";
});

processImageButton.addEventListener("click", () => {
  if (!selectedImage) {
    imageStatus.textContent = "Choose an image first.";
    return;
  }
  void redactImage(selectedImage);
});

cancelImageButton.addEventListener("click", () => {
  imageJob?.cancel();
  imageJob = undefined;
  cancelImageButton.hidden = true;
  processImageButton.disabled = false;
  imageInput.disabled = false;
  imageStatus.textContent = "Image processing cancelled.";
});

async function redactImage(file: File): Promise<void> {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    imageStatus.textContent = "Choose a PNG, JPEG, or WebP image.";
    return;
  }
  if (file.size === 0 || file.size > MAX_IMAGE_BYTES) {
    imageStatus.textContent = "Image must be smaller than 20 MB.";
    return;
  }

  const mode = processingMode();
  if (mode === "fast") {
    imageStatus.textContent =
      "Fast mode skips image analysis. Choose Balanced or Deep.";
    return;
  }

  processImageButton.disabled = true;
  imageInput.disabled = true;
  cancelImageButton.hidden = false;
  clearImageResult();
  imageStatus.textContent = "Preparing local image scan…";
  imageJob?.cancel();
  const job = startImageRedaction(
    file,
    mode,
    {
      threshold: 0.68,
      includeIp: false,
    },
    {
      modelBasePath: "/models/",
      tesseractWorkerPath: "/vision/worker.min.js",
      tesseractCorePath: "/vision/tesseract-core-lstm.wasm.js",
      tesseractLangPath: "/vision/",
    },
    ({ stage, percent }) => {
      const label = {
        "loading-model": "Loading local face model",
        "detecting-faces": "Detecting faces",
        "reading-text": "Reading text locally",
        masking: "Masking image regions",
      }[stage];
      imageStatus.textContent = `${label}… ${percent}%`;
    },
  );
  imageJob = job;
  const started = Date.now();

  try {
    const result = await job.result;
    if (imageJob !== job) return;
    if (imageObjectUrl) URL.revokeObjectURL(imageObjectUrl);
    imageObjectUrl = URL.createObjectURL(result.image);
    imagePreview.src = imageObjectUrl;
    imagePreview.hidden = false;
    downloadImage.href = imageObjectUrl;
    downloadImage.download = redactedFileName(file.name);
    downloadImage.hidden = false;

    const textSummary =
      mode === "deep"
        ? `${result.plan.sensitiveTextCount} sensitive text region(s)`
        : "OCR skipped in Balanced mode";
    imageStatus.textContent = `${result.plan.faceCount} face(s) masked; ${textSummary}.`;
    try {
      const audit = await buildAuditRecord([], {
        originalText: "",
        source: "image",
        mode,
        durationMs: Date.now() - started,
      });
      audit.summary = result.plan.summary;
      appendAudit(audit);
    } catch {
      imageStatus.textContent +=
        " Redacted image is ready, but audit metadata could not be created.";
    }
  } catch (error) {
    if (imageJob !== job) return;
    imageStatus.textContent =
      error instanceof Error && error.name === "AbortError"
        ? "Image processing cancelled."
        : "Image processing failed locally. If this is the first image scan, connect once to cache the local models.";
  } finally {
    if (imageJob === job) imageJob = undefined;
    cancelImageButton.hidden = true;
    processImageButton.disabled = false;
    imageInput.disabled = false;
  }
}

function redactedFileName(name: string): string {
  const base = name.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_-]/g, "_");
  return `${base || "image"}-redacted.png`;
}

function clearImageResult(): void {
  if (imageObjectUrl) URL.revokeObjectURL(imageObjectUrl);
  imageObjectUrl = undefined;
  imagePreview.removeAttribute("src");
  imagePreview.hidden = true;
  downloadImage.removeAttribute("href");
  downloadImage.hidden = true;
}

function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

exportJsonButton.addEventListener("click", () => {
  downloadBlob(
    new Blob([JSON.stringify(audits, null, 2)], {
      type: "application/json",
    }),
    "privacyshield-audit.json",
  );
});

exportCsvButton.addEventListener("click", () => {
  if (!audits.length) return;
  downloadBlob(
    new Blob([buildAuditCsv(audits)], { type: "text/csv" }),
    "privacyshield-audit.csv",
  );
});

clearAuditButton.addEventListener("click", () => {
  audits.length = 0;
  renderAudits();
  setStatus("Session audit history cleared.");
});

modeSelect.addEventListener("change", () => {
  tierDescription.textContent =
    modeSelect.value === "auto"
      ? "Auto selects a tier from this device's available resources."
      : `${modeSelect.options[modeSelect.selectedIndex]?.text ?? modeSelect.value} processing selected.`;
});

function receiveShareMessage(event: MessageEvent<unknown>): void {
  if (!isRecord(event.data) || event.data.type !== "privacyShield:share:data") {
    return;
  }
  const token = new URLSearchParams(location.search).get("share");
  if (!token || event.data.token !== token) return;

  const text = typeof event.data.text === "string" ? event.data.text : "";
  if (text.length > MAX_SHARE_TEXT_LENGTH) {
    setStatus("Shared text exceeds the 1 MB limit and was not loaded.");
  } else if (text) {
    inputText.value = text;
    setStatus("Shared text is ready for local redaction.");
  }

  const files = Array.isArray(event.data.files)
    ? event.data.files.filter((file): file is File => file instanceof File)
    : [];
  if (files.length > 1) {
    imageStatus.textContent = "Share one image at a time.";
  } else if (files[0]) {
    setSelectedImage(files[0]);
    setStatus("Shared image is ready for local redaction.");
  }
  history.replaceState(null, "", location.pathname + location.hash);
}

function setSelectedImage(file: File): void {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    imageStatus.textContent = "Shared file is not a supported image.";
    return;
  }
  if (file.size === 0 || file.size > MAX_IMAGE_BYTES) {
    imageStatus.textContent = "Shared image must be smaller than 20 MB.";
    return;
  }
  selectedImage = file;
  clearImageResult();
  imageInput.value = "";
  imageName.textContent = file.name || "Shared image";
  imageStatus.textContent = "Ready to process locally.";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function prepareShareTarget(registration: ServiceWorkerRegistration): void {
  const token = new URLSearchParams(location.search).get("share");
  if (!token) return;

  window.setTimeout(() => {
    if (location.search.includes("share=")) {
      setStatus(
        "The shared content could not be received. Please share again.",
      );
      history.replaceState(null, "", location.pathname + location.hash);
    }
  }, 20_000);

  const worker =
    navigator.serviceWorker.controller ?? registration.active ?? undefined;
  worker?.postMessage({ type: "privacyShield:share:ready", token });
}

window.addEventListener("online", () => {
  offlineStatus.textContent = "Local processing; no account or upload.";
});
window.addEventListener("offline", () => {
  offlineStatus.textContent =
    "Offline — cached app and local models available.";
});
if (!navigator.onLine) {
  offlineStatus.textContent =
    "Offline — cached app and local models available.";
}

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.addEventListener("message", receiveShareMessage);
  void navigator.serviceWorker
    .register("/sw.js")
    .then(() => navigator.serviceWorker.ready)
    .then(prepareShareTarget)
    .catch(() => {
      setStatus(
        "Offline support could not be enabled. Local redaction remains available.",
      );
    });
}

renderAudits();
