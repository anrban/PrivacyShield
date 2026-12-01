import {
  buildAuditRecord,
  detectTier,
  InMemoryTokenVault,
  redact,
  restoreTokens,
  version as coreVersion,
  type AuditRecord,
  type ImageBox,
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
const includeNamesCheckbox = byId<HTMLInputElement>("include-names");
const status = byId("status");
const inputText = byId<HTMLTextAreaElement>("input-text");
const outputText = byId<HTMLTextAreaElement>("output-text");
const textStatus = byId("text-status");
const redactTextButton = byId<HTMLButtonElement>("redact-text");
const copyTextButton = byId<HTMLButtonElement>("copy-text");
const clearTextButton = byId<HTMLButtonElement>("clear-text");
const restoreTokensButton = byId<HTMLButtonElement>("restore-tokens");
const clearTokenVaultButton = byId<HTMLButtonElement>("clear-token-vault");
const tokenStatus = byId("token-status");
const imageInput = byId<HTMLInputElement>("image-file");
const imageName = byId("image-name");
const imageSelection = byId("image-selection");
const sourcePreview = byId<HTMLImageElement>("image-source-preview");
const selectionSurface = byId<HTMLDivElement>("selection-surface");
const selectionBox = byId<HTMLDivElement>("selection-box");
const selectionStatus = byId("selection-status");
const maskEntireImageButton = byId<HTMLButtonElement>("mask-entire-image");
const clearImageSelectionButton = byId<HTMLButtonElement>(
  "clear-image-selection",
);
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
const tokenVault = new InMemoryTokenVault(crypto.randomUUID().slice(0, 8));
let selectedImage: File | undefined;
let imageJob: ImageRedactionJob | undefined;
let imageObjectUrl: string | undefined;
let sourceObjectUrl: string | undefined;
let manualRegion: ImageBox | undefined;
let selectionStart: { left: number; top: number } | undefined;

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
      includeNamesAndAddresses: includeNamesCheckbox.checked,
      tokenVault,
    });
    outputText.value = result.sanitized;
    copyTextButton.disabled = false;
    restoreTokensButton.disabled = maskStyle() !== "token";
    tokenStatus.textContent =
      maskStyle() === "token"
        ? "Tokens can be restored while this page remains open and the vault is not cleared."
        : "Reversible token mappings exist only in this page's memory.";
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
  restoreTokensButton.disabled = true;
});

restoreTokensButton.addEventListener("click", () => {
  outputText.value = restoreTokens(outputText.value, tokenVault);
  restoreTokensButton.disabled = true;
  tokenStatus.textContent =
    "Known session tokens were restored locally. The token vault remains in memory until cleared or this page is closed.";
});

clearTokenVaultButton.addEventListener("click", () => {
  tokenVault.clear();
  restoreTokensButton.disabled = true;
  tokenStatus.textContent =
    "Token mappings cleared from memory. Existing tokens can no longer be restored.";
});

imageInput.addEventListener("change", () => {
  setSelectedImage(imageInput.files?.[0]);
});

selectionSurface.addEventListener("pointerdown", (event) => {
  const point = selectionPoint(event);
  if (!point || processImageButton.disabled) return;
  event.preventDefault();
  selectionStart = point;
  setManualRegion(undefined);
  selectionSurface.setPointerCapture?.(event.pointerId);
});

selectionSurface.addEventListener("pointermove", (event) => {
  if (!selectionStart) return;
  const point = selectionPoint(event);
  if (point) renderSelectionBox(boxFromPoints(selectionStart, point));
});

selectionSurface.addEventListener("pointerup", (event) => {
  if (!selectionStart) return;
  const point = selectionPoint(event);
  const region = point ? boxFromPoints(selectionStart, point) : undefined;
  selectionStart = undefined;
  setManualRegion(
    region && region.width >= 2 && region.height >= 2 ? region : undefined,
  );
});

selectionSurface.addEventListener("pointercancel", () => {
  selectionStart = undefined;
  setManualRegion(undefined);
});

selectionSurface.addEventListener("keydown", (event) => {
  if (
    (event.key !== "Enter" && event.key !== " ") ||
    processImageButton.disabled
  ) {
    return;
  }
  event.preventDefault();
  selectWholeImageRegion();
});

maskEntireImageButton.addEventListener("click", selectWholeImageRegion);
clearImageSelectionButton.addEventListener("click", () => {
  setManualRegion(undefined);
});

processImageButton.addEventListener("click", () => {
  if (!selectedImage) {
    imageStatus.textContent = "Choose an image first.";
    return;
  }
  void redactImage(selectedImage, manualRegion ? [manualRegion] : []);
});

cancelImageButton.addEventListener("click", () => {
  imageJob?.cancel();
  imageJob = undefined;
  setImageControlsDisabled(false);
  imageStatus.textContent = "Image processing cancelled.";
});

async function redactImage(
  file: File,
  manualRegions: readonly ImageBox[] = [],
): Promise<void> {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    imageStatus.textContent = "Choose a PNG, JPEG, or WebP image.";
    return;
  }
  if (file.size === 0 || file.size > MAX_IMAGE_BYTES) {
    imageStatus.textContent = "Image must be smaller than 20 MB.";
    return;
  }

  const mode = processingMode();
  if (mode === "fast" && manualRegions.length === 0) {
    imageStatus.textContent =
      "Fast mode skips automatic image analysis. Select an area to mask or choose Balanced or Deep.";
    return;
  }

  setImageControlsDisabled(true);
  clearImageResult();
  imageStatus.textContent = "Preparing local image scan…";
  imageJob?.cancel();
  const job = startImageRedaction(
    file,
    mode,
    {
      threshold: 0.68,
      includeIp: false,
      includeNamesAndAddresses: includeNamesCheckbox.checked,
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
    manualRegions,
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

    const summary: string[] = [];
    if (mode !== "fast") {
      summary.push(`${result.plan.faceCount} face(s) masked`);
    }
    if (mode === "deep") {
      summary.push(
        `${result.plan.sensitiveTextCount} sensitive text region(s) masked`,
      );
    } else if (mode === "balanced") {
      summary.push("OCR skipped in Balanced mode");
    }
    const manualCount = result.plan.regions.filter(
      (region) => region.kind === "manual",
    ).length;
    if (manualCount) {
      summary.push(`${manualCount} selected area(s) fully masked`);
    }
    imageStatus.textContent = `${summary.join("; ")}.`;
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
    setImageControlsDisabled(false);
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

function setSelectedImage(file?: File, clearInput = false): void {
  clearImageResult();
  clearSelectionPreview();
  selectedImage = undefined;
  if (clearInput) imageInput.value = "";
  if (!file) {
    imageName.textContent = "No image selected.";
    imageStatus.textContent = "";
    return;
  }
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    imageName.textContent = "No image selected.";
    imageStatus.textContent = "Choose a PNG, JPEG, or WebP image.";
    return;
  }
  if (file.size === 0 || file.size > MAX_IMAGE_BYTES) {
    imageName.textContent = "No image selected.";
    imageStatus.textContent = "Image must be smaller than 20 MB.";
    return;
  }

  selectedImage = file;
  imageName.textContent = file.name || "Shared image";
  imageSelection.hidden = false;
  imageStatus.textContent = "Ready to process locally.";
  sourcePreview.onload = () => {
    if (selectedImage !== file) return;
    selectionStatus.textContent = "No manual region selected.";
  };
  sourcePreview.onerror = () => {
    if (selectedImage !== file) return;
    imageStatus.textContent =
      "The image preview could not be loaded. Automatic local redaction is still available.";
  };
  try {
    sourceObjectUrl = URL.createObjectURL(file);
    sourcePreview.src = sourceObjectUrl;
  } catch {
    imageSelection.hidden = true;
    imageStatus.textContent =
      "The image preview is unavailable. Automatic local redaction is still available.";
  }
}

function clearSelectionPreview(): void {
  if (sourceObjectUrl) URL.revokeObjectURL(sourceObjectUrl);
  sourceObjectUrl = undefined;
  sourcePreview.onload = null;
  sourcePreview.onerror = null;
  sourcePreview.removeAttribute("src");
  imageSelection.hidden = true;
  selectionStart = undefined;
  setManualRegion(undefined);
}

function selectWholeImageRegion(): void {
  const width = sourcePreview.naturalWidth;
  const height = sourcePreview.naturalHeight;
  if (width > 0 && height > 0) {
    setManualRegion({ left: 0, top: 0, width, height });
  }
}

function selectionPoint(
  event: PointerEvent,
): { left: number; top: number } | undefined {
  const rect = selectionSurface.getBoundingClientRect();
  const width = sourcePreview.naturalWidth;
  const height = sourcePreview.naturalHeight;
  if (rect.width <= 0 || rect.height <= 0 || width <= 0 || height <= 0) {
    return undefined;
  }
  return {
    left: Math.max(
      0,
      Math.min(width, ((event.clientX - rect.left) / rect.width) * width),
    ),
    top: Math.max(
      0,
      Math.min(height, ((event.clientY - rect.top) / rect.height) * height),
    ),
  };
}

function boxFromPoints(
  start: { left: number; top: number },
  end: { left: number; top: number },
): ImageBox {
  const left = Math.min(start.left, end.left);
  const top = Math.min(start.top, end.top);
  return {
    left,
    top,
    width: Math.abs(start.left - end.left),
    height: Math.abs(start.top - end.top),
  };
}

function renderSelectionBox(region?: ImageBox): void {
  const width = sourcePreview.naturalWidth;
  const height = sourcePreview.naturalHeight;
  if (!region || width <= 0 || height <= 0) {
    selectionBox.hidden = true;
    return;
  }
  selectionBox.style.left = `${(region.left / width) * 100}%`;
  selectionBox.style.top = `${(region.top / height) * 100}%`;
  selectionBox.style.width = `${(region.width / width) * 100}%`;
  selectionBox.style.height = `${(region.height / height) * 100}%`;
  selectionBox.hidden = false;
}

function setManualRegion(region?: ImageBox): void {
  manualRegion = region;
  renderSelectionBox(region);
  selectionSurface.setAttribute("aria-pressed", String(region !== undefined));
  selectionStatus.textContent = region
    ? "This selected area will be completely blacked out."
    : "No manual region selected.";
}

function setImageControlsDisabled(disabled: boolean): void {
  processImageButton.disabled = disabled;
  imageInput.disabled = disabled;
  cancelImageButton.hidden = !disabled;
  maskEntireImageButton.disabled = disabled;
  clearImageSelectionButton.disabled = disabled;
  selectionSurface.setAttribute("aria-disabled", String(disabled));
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
    setSelectedImage(files[0], true);
    setStatus("Shared image is ready for local redaction.");
  }
  history.replaceState(null, "", location.pathname + location.hash);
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
