import {
  InMemoryTokenVault,
  applyMasking,
  type Finding,
  type MaskStyle,
  type ScanOptions,
} from "@privacyshield/core";

import { createScanClient, type ScanClient } from "./scan-client";
import {
  ENTITY_TYPES,
  MASKED_COUNT_KEY,
  SETTINGS_KEY,
  defaultSettings,
  loadSettings,
  parseSettings,
} from "./settings";
import {
  GENERIC_SITE,
  isPromptFieldContext,
  siteForHost,
  type SiteConfig,
} from "./sites";
import {
  insertTextAtSelection,
  readTextFromInput,
  setTextIntoInput,
  type TextInputElement,
} from "./set-text";
import {
  inspectNetworkBody,
  MAX_NETWORK_BODY_CHARS,
  NETWORK_SCAN_TIMEOUT_MS,
} from "./network-policy";
import {
  NETWORK_AUDIT_MESSAGE,
  NETWORK_BRIDGE_CHANNEL,
  type NetworkAuditEntry,
  type NetworkInspectMessage,
  type NetworkResultMessage,
  type NetworkSkippedMessage,
} from "./network-protocol";

initializeContentProtection(siteForHost(location.hostname) ?? GENERIC_SITE);

interface QueuedPaste {
  input: TextInputElement;
  text: string;
}

interface ReviewState {
  input: TextInputElement;
  text: string;
  findings: Finding[];
  eventTarget: EventTarget;
  kind: "enter" | "click";
  sendButton?: HTMLElement;
  enabled: boolean[];
  maskStyle: MaskStyle;
  confirmedOriginal: boolean;
}

function initializeContentProtection(site: SiteConfig): void {
  const ui = createPageUi();
  const replayTargets = new WeakSet<EventTarget>();
  const pendingInputs = new WeakSet<Element>();
  const queuedPastes: QueuedPaste[] = [];
  let settings = defaultSettings();
  let settingsReady = false;
  let maskedThisSession = 0;
  let activeReview: ReviewState | undefined;
  let scanner: ScanClient | undefined;
  let pasteTimer = 0;
  let processingPastes = false;
  let pendingNetworkInspections = 0;

  const getScanner = (): ScanClient => {
    scanner ??= createScanClient();
    return scanner;
  };

  const scanText = async (text: string): Promise<Finding[]> => {
    const enabledEntities = ENTITY_TYPES.filter(
      (type) => settings.entities[type],
    );
    const options: ScanOptions = {
      threshold: settings.threshold,
      enabledEntities,
      includeIp: settings.entities.IP,
    };
    return getScanner().scan(text, options);
  };

  const isSiteEnabled = (): boolean =>
    settingsReady &&
    (site.id ? settings.sites[site.id] : settings.protectAllSites);

  const updateBadge = (message?: string): void => {
    ui.updateBadge(
      isSiteEnabled(),
      maskedThisSession,
      message,
      site.id !== undefined || isSiteEnabled(),
    );
  };

  const addMaskedCount = (count: number): void => {
    maskedThisSession += count;
    updateBadge();
    void chrome.storage.local
      .get(MASKED_COUNT_KEY)
      .then((stored) => {
        const previous = stored[MASKED_COUNT_KEY];
        const total = typeof previous === "number" ? previous : 0;
        return chrome.storage.local.set({
          [MASKED_COUNT_KEY]: total + count,
        });
      })
      .catch(() => {
        ui.setStatus(
          "Protection is active; aggregate count could not be saved.",
        );
      });
  };

  const settingsLoad = async (): Promise<void> => {
    try {
      settings = await loadSettings();
      settingsReady = true;
      updateBadge();
      sendNetworkConfig();
    } catch {
      settingsReady = false;
      updateBadge("Settings unavailable; message sending is paused.");
      sendNetworkConfig();
    }
  };

  const readSettingsChange = (
    changes: Record<string, chrome.storage.StorageChange>,
    areaName: string,
  ): void => {
    if (areaName !== "local" || !(SETTINGS_KEY in changes)) return;
    const change = changes[SETTINGS_KEY];
    settings = parseSettings(change.newValue);
    settingsReady = true;
    updateBadge();
    sendNetworkConfig();
  };

  const sendNetworkConfig = (): void => {
    window.postMessage(
      {
        channel: NETWORK_BRIDGE_CHANNEL,
        type: "config",
        enabled: site.id !== undefined && isSiteEnabled(),
      },
      location.origin,
    );
  };

  const addNetworkAuditEntry = (entry: NetworkAuditEntry): void => {
    void chrome.runtime
      .sendMessage({ type: NETWORK_AUDIT_MESSAGE, entry })
      .then((response: unknown) => {
        if (!isRecord(response) || response.saved !== true) {
          ui.setStatus("Network activity could not be saved locally.");
        }
      })
      .catch(() => {
        ui.setStatus("Network activity could not be saved locally.");
      });
  };

  const handleNetworkMessage = (event: MessageEvent<unknown>): void => {
    if (!site.id) return;
    if (event.source !== window || event.origin !== location.origin) return;
    if (
      !isRecord(event.data) ||
      event.data.channel !== NETWORK_BRIDGE_CHANNEL
    ) {
      return;
    }

    if (event.data.type === "skipped" && isNetworkSkipped(event.data)) {
      if (event.data.site !== site.id) return;
      const entry = makeNetworkAuditEntry({
        site: event.data.site,
        method: event.data.method,
        mode: settings.networkMode,
        outcome: event.data.outcome,
        summary: {},
        durationMs: 0,
      });
      addNetworkAuditEntry(entry);
      return;
    }
    if (event.data.type !== "inspect" || !isNetworkInspect(event.data)) return;
    void inspectAndReply(event.data);
  };

  const inspectAndReply = async (
    request: NetworkInspectMessage,
  ): Promise<void> => {
    if (!site.id) return;
    if (
      !settingsReady ||
      !isSiteEnabled() ||
      request.site !== site.id ||
      request.body.length > MAX_NETWORK_BODY_CHARS ||
      pendingNetworkInspections >= 4
    ) {
      replyToNetworkRequest({
        channel: NETWORK_BRIDGE_CHANNEL,
        type: "result",
        requestId: request.requestId,
        outcome: "failed-open",
        summary: {},
        durationMs: 0,
      });
      addNetworkAuditEntry(
        makeNetworkAuditEntry({
          site: site.id,
          method: request.method,
          mode: settings.networkMode,
          outcome: "failed-open",
          summary: {},
          durationMs: 0,
        }),
      );
      return;
    }

    pendingNetworkInspections += 1;
    const networkMode = settings.networkMode;
    let response: NetworkResultMessage;
    try {
      const result = await inspectNetworkBody(
        request.body,
        networkMode,
        settings.maskStyle,
        {
          threshold: settings.threshold,
          enabledEntities: ENTITY_TYPES.filter(
            (type) => settings.entities[type],
          ),
          includeIp: settings.entities.IP,
        },
        (text, options) =>
          getScanner().scan(text, options, NETWORK_SCAN_TIMEOUT_MS),
      );
      response = {
        channel: NETWORK_BRIDGE_CHANNEL,
        type: "result",
        requestId: request.requestId,
        outcome: result.outcome,
        ...(result.body === undefined ? {} : { body: result.body }),
        summary: result.summary,
        durationMs: result.durationMs,
      };
      addNetworkAuditEntry(
        makeNetworkAuditEntry({
          site: site.id,
          method: request.method,
          mode: networkMode,
          outcome: result.outcome,
          summary: result.summary,
          durationMs: result.durationMs,
        }),
      );
      if (result.outcome === "masked") {
        addMaskedCount(
          Object.values(result.summary).reduce(
            (total, count) => total + (count ?? 0),
            0,
          ),
        );
        ui.setStatus("Sensitive data was masked in an outgoing request.");
      } else if (result.outcome === "warned") {
        ui.setStatus(
          `Potential sensitive data in an outgoing request (${formatSummary(result.summary)}); allowed in Warn mode.`,
        );
      } else if (result.outcome === "failed-open") {
        ui.setStatus("Network scan failed; the request was allowed unchanged.");
      }
    } catch {
      response = {
        channel: NETWORK_BRIDGE_CHANNEL,
        type: "result",
        requestId: request.requestId,
        outcome: "failed-open",
        summary: {},
        durationMs: 0,
      };
      addNetworkAuditEntry(
        makeNetworkAuditEntry({
          site: request.site,
          method: request.method,
          mode: networkMode,
          outcome: "failed-open",
          summary: {},
          durationMs: 0,
        }),
      );
      ui.setStatus("Network scan failed; the request was allowed unchanged.");
    } finally {
      pendingNetworkInspections -= 1;
    }
    replyToNetworkRequest(response);
  };

  const replyToNetworkRequest = (message: NetworkResultMessage): void => {
    window.postMessage(message, location.origin);
  };

  const makeNetworkAuditEntry = (
    details: Omit<NetworkAuditEntry, "id" | "timestamp">,
  ): NetworkAuditEntry => ({
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    ...details,
  });

  const formatSummary = (summary: Partial<Record<string, number>>): string =>
    Object.entries(summary)
      .map(([type, count]) => `${type} × ${count}`)
      .join(", ");

  const ensureReady = (event: Event): boolean => {
    if (settingsReady) return true;
    event.preventDefault();
    event.stopImmediatePropagation();
    updateBadge("Settings unavailable; message sending is paused.");
    return false;
  };

  const handleKeydown = (event: KeyboardEvent): void => {
    if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
    const input = getInputFromTarget(event.target);
    if (!input) return;
    if (replayTargets.has(event.target as EventTarget)) {
      replayTargets.delete(event.target as EventTarget);
      return;
    }
    if (!ensureReady(event) || !isSiteEnabled()) return;
    interceptSend(event, input, "enter");
  };

  const handleClick = (event: MouseEvent): void => {
    const button = getSendButtonFromTarget(event.target);
    if (!button) return;
    if (replayTargets.has(button)) {
      replayTargets.delete(button);
      return;
    }
    if (!ensureReady(event) || !isSiteEnabled()) return;
    const input = findPromptInput();
    if (!input) return;
    interceptSend(event, input, "click", button);
  };

  const interceptSend = (
    event: Event,
    input: TextInputElement,
    kind: "enter" | "click",
    button?: HTMLElement,
  ): void => {
    const text = readTextFromInput(input);
    if (!text.trim()) return;
    if (pendingInputs.has(input)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }

    event.preventDefault();
    event.stopImmediatePropagation();
    pendingInputs.add(input);
    void scanText(text)
      .then((findings) => {
        if (findings.length === 0) {
          pendingInputs.delete(input);
          replaySend(input, event.target ?? input, kind, button);
          return;
        }

        activeReview = {
          input,
          text,
          findings,
          eventTarget: event.target ?? input,
          kind,
          sendButton: button ?? findSendButton(input),
          enabled: findings.map(() => true),
          maskStyle: settings.maskStyle,
          confirmedOriginal: false,
        };
        ui.showReview(
          activeReview,
          (review) => {
            const selected = review.findings.filter(
              (_, index) => review.enabled[index],
            );
            if (selected.length === 0) return;
            const masked = applyMasking(
              review.text,
              selected,
              review.maskStyle,
              new InMemoryTokenVault(),
            );
            setTextIntoInput(review.input, masked);
            closeReview(review, true);
            addMaskedCount(selected.length);
            replaySend(
              review.input,
              review.eventTarget,
              review.kind,
              review.sendButton,
            );
          },
          (review) => {
            closeReview(review, true);
            replaySend(
              review.input,
              review.eventTarget,
              review.kind,
              review.sendButton,
            );
          },
          (review) => closeReview(review, false),
          () => activeReview,
          (review) => {
            activeReview = review;
            ui.refreshReview(review);
          },
        );
      })
      .catch(() => {
        pendingInputs.delete(input);
        ui.setStatus(
          "Local scan failed; the message was not sent. Please retry.",
        );
      });
  };

  const closeReview = (review: ReviewState, restorePending: boolean): void => {
    activeReview = undefined;
    ui.closeReview();
    if (restorePending) pendingInputs.delete(review.input);
    review.input.focus();
  };

  const replaySend = (
    input: TextInputElement,
    originalTarget: EventTarget,
    kind: "enter" | "click",
    sendButton?: HTMLElement,
  ): void => {
    const button = sendButton?.isConnected ? sendButton : findSendButton(input);
    if (button) {
      replayTargets.add(button);
      button.click();
      return;
    }
    replayTargets.add(input);
    input.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: kind === "enter" ? "Enter" : "",
        bubbles: true,
        cancelable: true,
      }),
    );
    if (kind === "click" && originalTarget instanceof HTMLElement) {
      replayTargets.add(originalTarget);
      originalTarget.click();
    }
  };

  const handlePaste = (event: ClipboardEvent): void => {
    const input = getInputFromTarget(event.target);
    const pastedText = event.clipboardData?.getData("text/plain");
    if (!input || !pastedText) return;
    if (!ensureReady(event) || !isSiteEnabled()) return;

    event.preventDefault();
    event.stopImmediatePropagation();
    queuedPastes.push({ input, text: pastedText });
    window.clearTimeout(pasteTimer);
    pasteTimer = window.setTimeout(() => {
      void processPasteQueue();
    }, 75);
  };

  const processPasteQueue = async (): Promise<void> => {
    if (processingPastes) return;
    processingPastes = true;
    try {
      while (queuedPastes.length > 0) {
        const paste = queuedPastes.shift();
        if (!paste) continue;
        const before = readTextFromInput(paste.input);
        try {
          const findings = await scanText(paste.text);
          const value = findings.length
            ? applyMasking(
                paste.text,
                findings,
                settings.maskStyle,
                new InMemoryTokenVault(),
              )
            : paste.text;
          insertTextAtSelection(paste.input, value);
          if (findings.length > 0) {
            addMaskedCount(findings.length);
            ui.showPasteBanner(findings.length, () => {
              setTextIntoInput(paste.input, before);
              paste.input.focus();
            });
          }
        } catch {
          insertTextAtSelection(paste.input, paste.text);
          ui.setStatus(
            "Local scan failed; pasted text was inserted unchanged.",
          );
        }
      }
    } finally {
      processingPastes = false;
      if (queuedPastes.length > 0) void processPasteQueue();
    }
  };

  document.addEventListener("keydown", handleKeydown, true);
  document.addEventListener("click", handleClick, true);
  document.addEventListener("paste", handlePaste, true);
  window.addEventListener("message", handleNetworkMessage);
  chrome.storage.onChanged.addListener(readSettingsChange);
  void settingsLoad();

  function getInputFromTarget(
    target: EventTarget | null,
  ): TextInputElement | null {
    if (!(target instanceof Element)) return null;
    for (const selector of site.inputSelectors) {
      const input = target.matches(selector)
        ? target
        : target.closest(selector);
      if (input && isTextInput(input) && isPromptInput(input)) return input;
    }
    return null;
  }

  function findPromptInput(): TextInputElement | null {
    for (const selector of site.inputSelectors) {
      const candidates = document.querySelectorAll(selector);
      for (const candidate of candidates) {
        if (
          isTextInput(candidate) &&
          isVisible(candidate) &&
          isPromptInput(candidate)
        ) {
          return candidate;
        }
      }
    }
    return null;
  }

  function getSendButtonFromTarget(
    target: EventTarget | null,
  ): HTMLElement | undefined {
    if (!(target instanceof Element)) return undefined;
    for (const selector of site.sendButtonSelectors) {
      const button = target.matches(selector)
        ? target
        : target.closest(selector);
      if (button instanceof HTMLElement) return button;
    }
    return undefined;
  }

  function findSendButton(input: TextInputElement): HTMLElement | undefined {
    const scope = input.closest("form") ?? document;
    for (const selector of site.sendButtonSelectors) {
      const button = scope.querySelector(selector);
      if (button instanceof HTMLElement && isVisible(button)) return button;
    }
    return undefined;
  }

  function isTextInput(element: Element): element is TextInputElement {
    return (
      element instanceof HTMLTextAreaElement ||
      element instanceof HTMLInputElement ||
      (element instanceof HTMLElement &&
        (element.isContentEditable ||
          element.getAttribute("contenteditable") === "true"))
    );
  }

  function isPromptInput(input: TextInputElement): boolean {
    if (!site.generic) return true;
    const form = input.closest("form");
    const context = [input, form, input.parentElement].flatMap((element) =>
      element
        ? [
            "aria-label",
            "placeholder",
            "data-placeholder",
            "title",
            "name",
            "id",
            "class",
            "data-testid",
          ].map((attribute) => element.getAttribute(attribute) ?? "")
        : [],
    );
    return isPromptFieldContext(context);
  }

  function isVisible(element: Element): boolean {
    return element.getClientRects().length > 0;
  }

  function createPageUi() {
    const host = document.createElement("div");
    host.setAttribute("data-privacyshield-ui", "true");
    host.hidden = true;
    const shadow = host.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = `
      :host { all: initial; color-scheme: light; font: 14px/1.45 system-ui, sans-serif; }
      .root { position: fixed; top: 14px; right: 14px; z-index: 2147483647; color: #14283c; }
      button, select, input { font: inherit; }
      button { cursor: pointer; }
      .badge { border: 1px solid #5b7d9d; border-radius: 999px; padding: 8px 12px; color: white; background: #123b5d; box-shadow: 0 2px 12px #0004; }
      .banner { margin-top: 8px; padding: 10px; border-radius: 8px; background: #e8f4ff; box-shadow: 0 2px 12px #0004; }
      .banner button { margin-left: 8px; }
      .status { max-width: 290px; margin-top: 5px; padding: 5px 8px; border-radius: 5px; background: #fff; box-shadow: 0 2px 12px #0003; }
      .modal-host { position: fixed; inset: 0; z-index: 2147483647; }
      .veil { position: absolute; inset: 0; display: grid; place-items: center; padding: 16px; background: #071725aa; }
      .dialog { box-sizing: border-box; width: min(940px, 100%); max-height: 92vh; overflow: auto; padding: 20px; border-radius: 12px; background: #fff; color: #14283c; box-shadow: 0 12px 50px #0008; }
      .dialog h2 { margin: 0 0 8px; font-size: 21px; }
      .warning { padding: 10px; border-left: 4px solid #c2410c; background: #fff7ed; }
      .controls { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; margin: 12px 0; }
      .findings { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 4px 12px; margin: 12px 0; }
      .finding { display: flex; gap: 8px; padding: 5px; border-radius: 5px; background: #f2f6fa; }
      .previews { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
      .previews section { min-width: 0; }
      pre { max-height: 220px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; padding: 10px; border: 1px solid #c5d2df; border-radius: 6px; background: #f8fafc; font: 12px/1.5 ui-monospace, monospace; }
      mark { border-radius: 2px; background: #ffd778; }
      mark.disabled { background: #dce3ea; text-decoration: line-through; }
      .actions { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; margin-top: 14px; }
      .actions button { min-height: 40px; padding: 8px 14px; border: 1px solid #7890a6; border-radius: 6px; background: #fff; color: #14283c; }
      .actions .primary { border-color: #145a32; background: #176b3a; color: white; }
      .actions .danger { border-color: #a33421; color: #8d291b; }
      @media (max-width: 650px) { .previews { grid-template-columns: 1fr; } .dialog { padding: 14px; } }
    `;
    const root = document.createElement("div");
    root.className = "root";
    const badge = document.createElement("button");
    badge.className = "badge";
    badge.type = "button";
    badge.addEventListener("click", () => {
      void chrome.runtime.openOptionsPage().catch(() => {
        setStatus("Settings page could not be opened.");
      });
    });
    const status = document.createElement("div");
    status.className = "status";
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    root.append(badge, status);
    shadow.append(style, root);
    document.documentElement.append(host);

    const updateBadge = (
      enabled: boolean,
      count: number,
      message?: string,
      visible = true,
    ): void => {
      host.hidden = !visible;
      badge.textContent = enabled
        ? `Protected · ${count} item(s) masked`
        : "Protection paused";
      badge.setAttribute(
        "aria-label",
        enabled
          ? `PrivacyShield protected; ${count} items masked this session. Open settings.`
          : "PrivacyShield protection is paused. Open settings.",
      );
      status.textContent = message ?? "";
    };

    const setStatus = (message: string): void => {
      status.textContent = message;
    };

    const showPasteBanner = (count: number, onUndo: () => void): void => {
      root.querySelector(".banner")?.remove();
      const banner = document.createElement("div");
      banner.className = "banner";
      banner.setAttribute("role", "status");
      banner.setAttribute("aria-live", "polite");
      const text = document.createTextNode(
        `${count} sensitive item(s) masked.`,
      );
      const undo = document.createElement("button");
      undo.type = "button";
      undo.textContent = "Undo";
      undo.addEventListener("click", () => {
        onUndo();
        banner.remove();
      });
      banner.append(text, undo);
      root.append(banner);
      window.setTimeout(() => banner.remove(), 10_000);
    };

    const showReview = (
      review: ReviewState,
      onSendMasked: (review: ReviewState) => void,
      onConfirmOriginal: (review: ReviewState) => void,
      onCancel: (review: ReviewState) => void,
      getCurrent: () => ReviewState | undefined,
      onChange: (review: ReviewState) => void,
    ): void => {
      shadow.querySelector(".modal-host")?.remove();
      const host = document.createElement("div");
      host.className = "modal-host";
      const veil = document.createElement("div");
      veil.className = "veil";
      const dialog = document.createElement("section");
      dialog.className = "dialog";
      dialog.setAttribute("role", "dialog");
      dialog.setAttribute("aria-modal", "true");
      dialog.setAttribute("aria-labelledby", "privacyshield-title");
      dialog.tabIndex = -1;
      const title = document.createElement("h2");
      title.id = "privacyshield-title";
      title.textContent = `${review.findings.length} sensitive item(s) detected`;
      const warning = document.createElement("p");
      warning.className = "warning";
      warning.textContent =
        "Review the masked preview before sending. Sending original text requires a second confirmation.";
      const controls = document.createElement("div");
      controls.className = "controls";
      const styleLabel = document.createElement("label");
      styleLabel.textContent = "Mask style ";
      const styleSelect = document.createElement("select");
      styleSelect.setAttribute("aria-label", "Mask style");
      for (const styleName of ["full", "partial", "token"] as const) {
        const option = document.createElement("option");
        option.value = styleName;
        option.textContent = styleName[0].toUpperCase() + styleName.slice(1);
        styleSelect.append(option);
      }
      styleSelect.value = review.maskStyle;
      styleSelect.addEventListener("change", () => {
        const current = getCurrent();
        if (!current) return;
        current.maskStyle = styleSelect.value as MaskStyle;
        onChange(current);
      });
      styleLabel.append(styleSelect);
      const selectedCount = document.createElement("span");
      controls.append(styleLabel, selectedCount);

      const list = document.createElement("div");
      list.className = "findings";
      review.findings.forEach((finding, index) => {
        const label = document.createElement("label");
        label.className = "finding";
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.checked = review.enabled[index];
        checkbox.setAttribute(
          "aria-label",
          `Mask ${finding.type} at characters ${finding.start} to ${finding.end}`,
        );
        const text = document.createTextNode(
          `${finding.type} · ${finding.end - finding.start} chars · ${Math.round(finding.confidence * 100)}%`,
        );
        checkbox.addEventListener("change", () => {
          const current = getCurrent();
          if (!current) return;
          current.enabled[index] = checkbox.checked;
          onChange(current);
        });
        label.append(checkbox, text);
        list.append(label);
      });

      const previews = document.createElement("div");
      previews.className = "previews";
      const beforeSection = document.createElement("section");
      const beforeTitle = document.createElement("h3");
      beforeTitle.textContent = "Before";
      const before = document.createElement("pre");
      before.setAttribute(
        "aria-label",
        "Original text with findings highlighted",
      );
      beforeSection.append(beforeTitle, before);
      const afterSection = document.createElement("section");
      const afterTitle = document.createElement("h3");
      afterTitle.textContent = "After";
      const after = document.createElement("pre");
      after.setAttribute("aria-label", "Masked text preview");
      afterSection.append(afterTitle, after);
      previews.append(beforeSection, afterSection);

      const actions = document.createElement("div");
      actions.className = "actions";
      const cancel = document.createElement("button");
      cancel.type = "button";
      cancel.textContent = "Cancel";
      cancel.addEventListener("click", () => onCancel(getCurrent() ?? review));
      const sendOriginal = document.createElement("button");
      sendOriginal.type = "button";
      sendOriginal.className = "danger";
      sendOriginal.textContent = "Send original";
      sendOriginal.addEventListener("click", () => {
        const current = getCurrent();
        if (!current) return;
        if (!current.confirmedOriginal) {
          current.confirmedOriginal = true;
          sendOriginal.textContent = "Confirm send original";
          sendOriginal.setAttribute(
            "aria-label",
            "Confirm sending the original unmasked text",
          );
          window.setTimeout(() => {
            const latest = getCurrent();
            if (latest) {
              latest.confirmedOriginal = false;
              sendOriginal.textContent = "Send original";
              sendOriginal.setAttribute("aria-label", "Send original");
            }
          }, 4000);
          return;
        }
        onConfirmOriginal(current);
      });
      const sendMasked = document.createElement("button");
      sendMasked.type = "button";
      sendMasked.className = "primary";
      sendMasked.textContent = "Send masked";
      sendMasked.addEventListener("click", () => {
        const current = getCurrent();
        if (current) onSendMasked(current);
      });
      actions.append(cancel, sendOriginal, sendMasked);
      dialog.append(title, warning, controls, list, previews, actions);
      veil.append(dialog);
      host.append(veil);
      shadow.append(host);

      const refresh = (current: ReviewState): void => {
        const selected = current.findings.filter(
          (_, index) => current.enabled[index],
        );
        selectedCount.textContent = `${selected.length} selected`;
        sendMasked.disabled = selected.length === 0;
        renderHighlighted(
          before,
          current.text,
          current.findings,
          current.enabled,
        );
        after.textContent = applyMasking(
          current.text,
          selected,
          current.maskStyle,
          new InMemoryTokenVault(),
        );
      };
      refresh(review);
      dialog.focus();
      host.addEventListener("keydown", (event) => {
        if (event.key === "Escape") onCancel(getCurrent() ?? review);
      });
      reviewRefresh = refresh;
    };

    let reviewRefresh: ((review: ReviewState) => void) | undefined;

    return {
      updateBadge,
      setStatus,
      showPasteBanner,
      showReview,
      refreshReview(review: ReviewState) {
        reviewRefresh?.(review);
      },
      closeReview() {
        shadow.querySelector(".modal-host")?.remove();
        reviewRefresh = undefined;
      },
    };
  }
}

function isNetworkInspect(value: unknown): value is NetworkInspectMessage {
  return (
    isRecord(value) &&
    value.channel === NETWORK_BRIDGE_CHANNEL &&
    value.type === "inspect" &&
    typeof value.requestId === "string" &&
    value.requestId.length <= 80 &&
    isSiteId(value.site) &&
    isNetworkMethod(value.method) &&
    typeof value.body === "string"
  );
}

function isNetworkSkipped(value: unknown): value is NetworkSkippedMessage {
  return (
    isRecord(value) &&
    value.channel === NETWORK_BRIDGE_CHANNEL &&
    value.type === "skipped" &&
    isSiteId(value.site) &&
    isNetworkMethod(value.method) &&
    (value.outcome === "failed-open" || value.outcome === "unsupported")
  );
}

function isNetworkMethod(value: unknown): value is "POST" | "PUT" | "PATCH" {
  return value === "POST" || value === "PUT" || value === "PATCH";
}

function isSiteId(value: unknown): value is SiteConfig["id"] {
  return (
    value === "chatgpt" ||
    value === "claude" ||
    value === "gemini" ||
    value === "perplexity" ||
    value === "localhost"
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function renderHighlighted(
  target: HTMLElement,
  text: string,
  findings: readonly Finding[],
  enabled: readonly boolean[],
): void {
  target.replaceChildren();
  let cursor = 0;
  findings.forEach((finding, index) => {
    target.append(document.createTextNode(text.slice(cursor, finding.start)));
    const mark = document.createElement("mark");
    if (!enabled[index]) mark.className = "disabled";
    mark.textContent = text.slice(finding.start, finding.end);
    target.append(mark);
    cursor = finding.end;
  });
  target.append(document.createTextNode(text.slice(cursor)));
}
