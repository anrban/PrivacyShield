import {
  ENTITY_TYPES,
  SITE_IDS,
  loadSettings,
  saveSettings,
  type PrivacyShieldSettings,
} from "./settings";
import {
  NETWORK_AUDIT_KEY,
  parseNetworkAudit,
  type NetworkAuditEntry,
} from "./network-protocol";

const sitesContainer = document.querySelector<HTMLElement>("#sites");
const entitiesContainer = document.querySelector<HTMLElement>("#entities");
const maskStyleSelect =
  document.querySelector<HTMLSelectElement>("#mask-style");
const thresholdInput = document.querySelector<HTMLInputElement>("#threshold");
const thresholdOutput =
  document.querySelector<HTMLOutputElement>("#threshold-value");
const saveButton = document.querySelector<HTMLButtonElement>("#save-settings");
const networkModeSelect =
  document.querySelector<HTMLSelectElement>("#network-mode");
const requestCount = document.querySelector<HTMLElement>(
  "#network-request-count",
);
const maskedCount = document.querySelector<HTMLElement>(
  "#network-masked-count",
);
const failedCount = document.querySelector<HTMLElement>(
  "#network-failed-count",
);
const auditRows = document.querySelector<HTMLTableSectionElement>(
  "#network-audit-rows",
);
const exportAuditButton = document.querySelector<HTMLButtonElement>(
  "#export-network-audit",
);
const clearAuditButton = document.querySelector<HTMLButtonElement>(
  "#clear-network-audit",
);
const status = document.querySelector<HTMLElement>("#status");
let settings: PrivacyShieldSettings;
let networkAudit: NetworkAuditEntry[] = [];

function addCheckbox(
  container: HTMLElement,
  id: string,
  labelText: string,
  checked: boolean,
): void {
  const label = document.createElement("label");
  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.id = id;
  checkbox.checked = checked;
  label.htmlFor = id;
  label.append(checkbox, document.createTextNode(labelText));
  container.append(label);
}

function setStatus(message: string): void {
  if (status) status.textContent = message;
}

async function initialize(): Promise<void> {
  try {
    settings = await loadSettings();
    if (sitesContainer) {
      for (const id of SITE_IDS) {
        addCheckbox(sitesContainer, `site-${id}`, id, settings.sites[id]);
      }
    }
    if (entitiesContainer) {
      for (const type of ENTITY_TYPES) {
        addCheckbox(
          entitiesContainer,
          `entity-${type}`,
          type.replaceAll("_", " "),
          settings.entities[type],
        );
      }
    }
    if (maskStyleSelect) maskStyleSelect.value = settings.maskStyle;
    if (networkModeSelect) networkModeSelect.value = settings.networkMode;
    if (thresholdInput) thresholdInput.value = String(settings.threshold);
    if (thresholdOutput) {
      thresholdOutput.value = settings.threshold.toFixed(2);
      thresholdOutput.textContent = settings.threshold.toFixed(2);
    }
  } catch {
    setStatus("Settings could not be loaded.");
    if (saveButton) saveButton.disabled = true;
    return;
  }
  chrome.storage.onChanged.addListener(handleStorageChange);
  try {
    await loadNetworkAudit();
  } catch {
    setStatus("Network activity could not be loaded.");
  }
}

thresholdInput?.addEventListener("input", () => {
  if (thresholdOutput) {
    const value = Number(thresholdInput.value);
    thresholdOutput.value = value.toFixed(2);
    thresholdOutput.textContent = value.toFixed(2);
  }
});

saveButton?.addEventListener("click", async () => {
  for (const id of SITE_IDS) {
    const checkbox = document.querySelector<HTMLInputElement>(`#site-${id}`);
    if (checkbox) settings.sites[id] = checkbox.checked;
  }
  for (const type of ENTITY_TYPES) {
    const checkbox = document.querySelector<HTMLInputElement>(
      `#entity-${type}`,
    );
    if (checkbox) settings.entities[type] = checkbox.checked;
  }
  settings.maskStyle =
    maskStyleSelect?.value === "full" ||
    maskStyleSelect?.value === "token" ||
    maskStyleSelect?.value === "partial"
      ? maskStyleSelect.value
      : settings.maskStyle;
  settings.networkMode =
    networkModeSelect?.value === "warn" || networkModeSelect?.value === "audit"
      ? networkModeSelect.value
      : "strict";
  settings.threshold = Number(thresholdInput?.value ?? settings.threshold);

  try {
    await saveSettings(settings);
    setStatus("Settings saved locally.");
  } catch {
    setStatus("Could not save settings.");
  }
});

exportAuditButton?.addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(networkAudit, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "privacyshield-network-audit.json";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
});

clearAuditButton?.addEventListener("click", () => {
  void chrome.storage.local
    .set({ [NETWORK_AUDIT_KEY]: [] })
    .then(() => setStatus("Network activity cleared locally."))
    .catch(() => setStatus("Network activity could not be cleared."));
});

async function loadNetworkAudit(): Promise<void> {
  const stored = await chrome.storage.local.get(NETWORK_AUDIT_KEY);
  networkAudit = parseNetworkAudit(stored[NETWORK_AUDIT_KEY]);
  renderNetworkAudit();
}

function handleStorageChange(
  changes: Record<string, chrome.storage.StorageChange>,
  areaName: string,
): void {
  if (areaName !== "local" || !(NETWORK_AUDIT_KEY in changes)) return;
  networkAudit = parseNetworkAudit(changes[NETWORK_AUDIT_KEY]?.newValue);
  renderNetworkAudit();
}

function renderNetworkAudit(): void {
  if (requestCount) requestCount.textContent = String(networkAudit.length);
  if (maskedCount) {
    maskedCount.textContent = String(
      networkAudit.filter((entry) => entry.outcome === "masked").length,
    );
  }
  if (failedCount) {
    failedCount.textContent = String(
      networkAudit.filter(
        (entry) =>
          entry.outcome === "failed-open" || entry.outcome === "unsupported",
      ).length,
    );
  }
  if (!auditRows) return;
  auditRows.replaceChildren();
  for (const entry of [...networkAudit].reverse()) {
    const row = document.createElement("tr");
    const values = [
      new Date(entry.timestamp).toLocaleString(),
      entry.site,
      entry.method,
      entry.mode,
      entry.outcome,
      Object.entries(entry.summary)
        .map(([type, count]) => `${type} × ${count}`)
        .join(", ") || "None",
      `${entry.durationMs} ms`,
    ];
    for (const value of values) {
      const cell = document.createElement("td");
      cell.textContent = value;
      row.append(cell);
    }
    auditRows.append(row);
  }
}

void initialize();
