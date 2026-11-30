import { InMemoryTokenVault, applyMasking } from "@privacyshield/core";

import { createScanWorkerClient } from "./scan-client";
import {
  ENTITY_TYPES,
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
const optionsButton =
  document.querySelector<HTMLButtonElement>("#open-options");
const siteName = document.querySelector<HTMLElement>("#site-name");
const status = document.querySelector<HTMLElement>("#status");

let settings: PrivacyShieldSettings;
let currentSite: ReturnType<typeof siteForHost>;
let activeTabId: number | undefined;

function setStatus(message: string): void {
  if (status) status.textContent = message;
}

async function initialize(): Promise<void> {
  try {
    settings = await loadSettings();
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
  } catch {
    setStatus("Settings could not be loaded.");
    if (protectionToggle) protectionToggle.disabled = true;
    if (sanitizeButton) sanitizeButton.disabled = true;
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

  const scanner = createScanWorkerClient();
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
    setStatus("Could not scan or copy this page. No page text was sent.");
  } finally {
    scanner.dispose();
    sanitizeButton.disabled = false;
  }
});

optionsButton?.addEventListener("click", () => {
  void chrome.runtime.openOptionsPage();
});

void initialize();
