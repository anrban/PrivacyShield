import {
  InMemoryTokenVault,
  applyMasking,
  detectTier,
  type ProcessingMode,
} from "@privacyshield/core";

import { startImageRedaction, type ImageRedactionJob } from "./image-client";
import { createScanClient } from "./scan-client";
import {
  ENTITY_TYPES,
  defaultSettings,
  loadSettings,
  parseSettings,
  saveSettings,
  type PrivacyShieldSettings,
} from "./settings";
import { siteForHost } from "./sites";

const protectionToggle =
  document.querySelector<HTMLInputElement>("#protection-toggle");
const modeSelect = document.querySelector<HTMLSelectElement>("#mode");
const sanitizeButton =
  document.querySelector<HTMLButtonElement>("#sanitize-page");
const imageInput = document.querySelector<HTMLInputElement>("#image-file");
const redactImageButton =
  document.querySelector<HTMLButtonElement>("#redact-image");
const captureImageButton =
  document.querySelector<HTMLButtonElement>("#capture-image");
const cancelImageButton =
  document.querySelector<HTMLButtonElement>("#cancel-image");
const imagePreview = document.querySelector<HTMLImageElement>("#image-preview");
const imageDownload =
  document.querySelector<HTMLAnchorElement>("#download-image");
const imageStatus = document.querySelector<HTMLElement>("#image-status");
const optionsButton =
  document.querySelector<HTMLButtonElement>("#open-options");
const siteName = document.querySelector<HTMLElement>("#site-name");
const status = document.querySelector<HTMLElement>("#status");

let settings: PrivacyShieldSettings = defaultSettings();
let settingsReady = false;
let currentSite: ReturnType<typeof siteForHost>;
let activeTabId: number | undefined;
let imageJob: ImageRedactionJob | undefined;
let imageObjectUrl: string | undefined;

function setStatus(message: string): void {
  if (status) status.textContent = message;
}

function setImageStatus(message: string): void {
  if (imageStatus) imageStatus.textContent = message;
}

async function initialize(): Promise<void> {
  try {
    settings = await loadSettings();
    settingsReady = true;
    const [tab] = await chrome.tabs.query({
      active: true,
      currentWindow: true,
    });
    activeTabId = tab?.id;
    if (tab?.url) {
      try {
        currentSite = siteForHost(new URL(tab.url).hostname);
      } catch {
        currentSite = undefined;
      }
    }

    if (siteName) {
      siteName.textContent = currentSite
        ? `Site: ${currentSite.id}`
        : "This page is not a supported site.";
    }
    if (protectionToggle) {
      protectionToggle.checked = currentSite
        ? settings.sites[currentSite.id]
        : false;
      protectionToggle.disabled = !currentSite;
    }
    if (modeSelect) modeSelect.value = settings.mode;
    if (sanitizeButton) sanitizeButton.disabled = activeTabId === undefined;
    if (captureImageButton) {
      captureImageButton.disabled = activeTabId === undefined;
    }
  } catch {
    setStatus("Settings could not be loaded.");
    if (protectionToggle) protectionToggle.disabled = true;
    if (sanitizeButton) sanitizeButton.disabled = true;
    if (captureImageButton) captureImageButton.disabled = true;
  }
}

protectionToggle?.addEventListener("change", () => {
  if (!currentSite) return;
  settings.sites[currentSite.id] = protectionToggle.checked;
  void saveSettings(settings)
    .then(() =>
      setStatus(
        protectionToggle.checked
          ? "Protection enabled for this site."
          : "Protection paused for this site.",
      ),
    )
    .catch(() => setStatus("Could not save this preference."));
});

modeSelect?.addEventListener("change", () => {
  settings = parseSettings({ ...settings, mode: modeSelect.value });
  void saveSettings(settings)
    .then(() => setStatus("Protection mode saved."))
    .catch(() => setStatus("Could not save this preference."));
});

sanitizeButton?.addEventListener("click", async () => {
  if (activeTabId === undefined) return;
  sanitizeButton.disabled = true;
  setStatus("Scanning page text locally…");

  const scanner = createScanClient();
  try {
    const [page] = await chrome.scripting.executeScript({
      target: { tabId: activeTabId },
      func: () => document.body?.innerText ?? "",
    });
    const text = page?.result ?? "";
    const enabledEntities = ENTITY_TYPES.filter(
      (type) => settings.entities[type],
    );
    const findings = await scanner.scan(text, {
      threshold: settings.threshold,
      enabledEntities,
      includeIp: settings.entities.IP,
    });
    const sanitized = applyMasking(
      text,
      findings,
      settings.maskStyle,
      new InMemoryTokenVault(),
    );
    await navigator.clipboard.writeText(sanitized);
    setStatus(
      findings.length
        ? `${findings.length} item(s) masked and copied.`
        : "No sensitive items found; page text copied.",
    );
  } catch {
    setStatus(
      "Local scan or copy failed; the page text was not sent to a site.",
    );
  } finally {
    sanitizeButton.disabled = false;
  }
});

redactImageButton?.addEventListener("click", () => {
  const file = imageInput?.files?.[0];
  if (!file) {
    setImageStatus("Choose an image first.");
    return;
  }
  void redactImage(file);
});

captureImageButton?.addEventListener("click", async () => {
  if (activeTabId === undefined) {
    setImageStatus("This tab cannot be captured.");
    return;
  }
  captureImageButton.disabled = true;
  setImageStatus("Capturing this tab locally…");
  try {
    const dataUrl = await chrome.tabs.captureVisibleTab({ format: "png" });
    const file = dataUrlToFile(dataUrl);
    await redactImage(file);
  } catch {
    setImageStatus("Could not capture this tab. Choose an image file instead.");
  } finally {
    captureImageButton.disabled = false;
  }
});

cancelImageButton?.addEventListener("click", () => {
  imageJob?.cancel();
  imageJob = undefined;
  setImageStatus("Image processing cancelled.");
  setImageControlsDisabled(false);
});

async function redactImage(file: File): Promise<void> {
  if (!settingsReady) {
    setImageStatus("Settings are unavailable; image processing is paused.");
    return;
  }
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    setImageStatus("Choose a PNG, JPEG, or WebP image.");
    return;
  }
  if (file.size === 0 || file.size > 20 * 1024 * 1024) {
    setImageStatus("Image must be smaller than 20 MB.");
    return;
  }

  const mode = getImageMode();
  if (mode === "fast") {
    setImageStatus("Fast mode skips image detection. Choose Balanced or Deep.");
    return;
  }

  imageJob?.cancel();
  setImageControlsDisabled(true);
  setImageStatus("Preparing local image scan…");
  const enabledEntities = ENTITY_TYPES.filter(
    (type) => settings.entities[type],
  );
  const job = startImageRedaction(
    file,
    mode,
    {
      threshold: settings.threshold,
      enabledEntities,
      includeIp: settings.entities.IP,
    },
    {
      modelBasePath: chrome.runtime.getURL("models/"),
      tesseractWorkerPath: chrome.runtime.getURL("vision/worker.min.js"),
      tesseractCorePath: chrome.runtime.getURL(
        "vision/tesseract-core-lstm.wasm.js",
      ),
      tesseractLangPath: chrome.runtime.getURL("vision/"),
    },
    ({ stage, percent }) => {
      const label = {
        "loading-model": "Loading local face model",
        "detecting-faces": "Detecting faces",
        "reading-text": "Reading text locally",
        masking: "Masking image regions",
      }[stage];
      setImageStatus(`${label}… ${percent}%`);
    },
  );
  imageJob = job;

  try {
    const result = await job.result;
    if (imageJob !== job) return;
    if (imageObjectUrl) URL.revokeObjectURL(imageObjectUrl);
    imageObjectUrl = URL.createObjectURL(result.image);
    if (imagePreview) {
      imagePreview.src = imageObjectUrl;
      imagePreview.hidden = false;
    }
    if (imageDownload) {
      imageDownload.href = imageObjectUrl;
      imageDownload.download = redactedFileName(file.name);
      imageDownload.hidden = false;
    }
    const textSummary =
      mode === "deep"
        ? `${result.plan.sensitiveTextCount} sensitive text region(s)`
        : "OCR skipped in Balanced mode";
    setImageStatus(`${result.plan.faceCount} face(s) masked; ${textSummary}.`);
  } catch (error) {
    if (imageJob !== job) return;
    setImageStatus(
      error instanceof Error &&
        error.message === "Fast mode does not run image detection."
        ? "Fast mode skips image detection. Choose Balanced or Deep."
        : error instanceof Error &&
            error.message === "Local face detection failed."
          ? "Local face detection is unavailable. No redacted image was created."
          : error instanceof Error && error.message === "Local OCR failed."
            ? "Local OCR failed. No redacted image was created."
            : "Image processing failed. No redacted image was created.",
    );
  } finally {
    if (imageJob === job) imageJob = undefined;
    setImageControlsDisabled(false);
  }
}

function getImageMode(): ProcessingMode {
  if (settings.mode !== "auto") return settings.mode;
  const connection = Reflect.get(navigator, "connection") as
    { saveData?: boolean } | undefined;
  const memory = Reflect.get(navigator, "deviceMemory");
  const detected = detectTier({
    hardwareConcurrency: navigator.hardwareConcurrency,
    deviceMemory: typeof memory === "number" ? memory : undefined,
    hasWebGPU: Reflect.has(navigator, "gpu"),
    saveData: connection?.saveData === true,
  }).tier;
  return detected === "deep" ? "balanced" : detected;
}

function setImageControlsDisabled(disabled: boolean): void {
  if (imageInput) imageInput.disabled = disabled;
  if (redactImageButton) redactImageButton.disabled = disabled;
  if (captureImageButton) {
    captureImageButton.disabled = disabled || activeTabId === undefined;
  }
  if (cancelImageButton) cancelImageButton.hidden = !disabled;
}

function dataUrlToFile(dataUrl: string): File {
  const [header, encoded] = dataUrl.split(",", 2);
  if (!header || !encoded || !header.startsWith("data:image/png")) {
    throw new Error("Unsupported screenshot data");
  }
  const bytes = Uint8Array.from(atob(encoded), (character) =>
    character.charCodeAt(0),
  );
  return new File([bytes], "screenshot.png", { type: "image/png" });
}

function redactedFileName(name: string): string {
  const base = name.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_-]/g, "_");
  return `${base || "image"}-redacted.png`;
}

optionsButton?.addEventListener("click", () => {
  void chrome.runtime.openOptionsPage();
});

void initialize();
