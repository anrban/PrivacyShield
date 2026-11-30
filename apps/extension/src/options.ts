import {
  ENTITY_TYPES,
  SITE_IDS,
  loadSettings,
  saveSettings,
  type PrivacyShieldSettings,
} from "./settings";

const sitesContainer = document.querySelector<HTMLElement>("#sites");
const entitiesContainer = document.querySelector<HTMLElement>("#entities");
const maskStyleSelect =
  document.querySelector<HTMLSelectElement>("#mask-style");
const thresholdInput = document.querySelector<HTMLInputElement>("#threshold");
const thresholdOutput =
  document.querySelector<HTMLOutputElement>("#threshold-value");
const saveButton = document.querySelector<HTMLButtonElement>("#save-settings");
const status = document.querySelector<HTMLElement>("#status");
let settings: PrivacyShieldSettings;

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
    if (thresholdInput) thresholdInput.value = String(settings.threshold);
    if (thresholdOutput) {
      thresholdOutput.value = settings.threshold.toFixed(2);
      thresholdOutput.textContent = settings.threshold.toFixed(2);
    }
  } catch {
    setStatus("Settings could not be loaded.");
    if (saveButton) saveButton.disabled = true;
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
  settings.threshold = Number(thresholdInput?.value ?? settings.threshold);

  try {
    await saveSettings(settings);
    setStatus("Settings saved locally.");
  } catch {
    setStatus("Could not save settings.");
  }
});

void initialize();
