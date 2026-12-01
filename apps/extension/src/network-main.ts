import type { SiteId } from "./settings";
import {
  MAX_NETWORK_BODY_CHARS,
  NETWORK_SCAN_TIMEOUT_MS,
  type NetworkOutcome,
} from "./network-policy";
import {
  NETWORK_BRIDGE_CHANNEL,
  type NetworkInspectMessage,
  type NetworkResultMessage,
  type NetworkSkippedMessage,
} from "./network-protocol";
import { siteForHost } from "./sites";

const INSPECTION_TIMEOUT_MS = NETWORK_SCAN_TIMEOUT_MS + 500;
const pageSite = siteForHost(location.hostname)?.id;
if (pageSite) installNetworkGuard(pageSite);

interface PendingInspection {
  resolve(message: NetworkResultMessage): void;
  timer: number;
}

interface RequestMetadata {
  method: string;
  url: string;
  async: boolean;
  cancelled: boolean;
}

interface MainDecision {
  outcome: NetworkOutcome;
  body?: string;
}

function installNetworkGuard(site: SiteId): void {
  const pending = new Map<string, PendingInspection>();
  const xhrRequests = new WeakMap<XMLHttpRequest, RequestMetadata>();
  const pendingXhrs = new WeakMap<XMLHttpRequest, RequestMetadata>();
  let enabled = true;
  let nextRequestId = 0;

  window.addEventListener("message", (event: MessageEvent<unknown>) => {
    if (event.source !== window || event.origin !== location.origin) return;
    if (
      !isRecord(event.data) ||
      event.data.channel !== NETWORK_BRIDGE_CHANNEL
    ) {
      return;
    }

    const configEnabled = event.data.enabled;
    if (event.data.type === "config" && typeof configEnabled === "boolean") {
      enabled = configEnabled;
      return;
    }

    if (
      event.data.type !== "result" ||
      typeof event.data.requestId !== "string"
    ) {
      return;
    }
    const inspection = pending.get(event.data.requestId);
    if (!inspection || !isNetworkResult(event.data)) return;
    clearTimeout(inspection.timer);
    pending.delete(event.data.requestId);
    inspection.resolve(event.data);
  });

  const originalFetch = window.fetch;
  window.fetch = function (
    input: RequestInfo | URL,
    init?: RequestInit,
  ): Promise<Response> {
    const request = getRequestMetadata(input, init);
    if (!enabled || !request || !isSupportedTarget(request.url, site)) {
      return originalFetch.call(window, input, init);
    }
    if (!isSupportedMethod(request.method)) {
      return originalFetch.call(window, input, init);
    }

    const body = init?.body;
    if (typeof body !== "string") {
      if (
        (body !== undefined && body !== null) ||
        (input instanceof Request && input.body !== null)
      ) {
        postSkipped(site, request.method);
      }
      return originalFetch.call(window, input, init);
    }
    if (body.length > MAX_NETWORK_BODY_CHARS) {
      postSkipped(site, request.method, "failed-open");
      return originalFetch.call(window, input, init);
    }

    return inspect(body, site, request.method).then((decision) =>
      originalFetch.call(
        window,
        input,
        decision.outcome === "masked" && decision.body !== undefined
          ? { ...init, body: decision.body }
          : init,
      ),
    );
  };

  const originalOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (
    method: string,
    url: string | URL,
    isAsync: boolean = true,
    username?: string | null,
    password?: string | null,
  ): void {
    const previous = xhrRequests.get(this);
    if (previous) previous.cancelled = true;
    pendingXhrs.delete(this);
    xhrRequests.set(this, {
      method: method.toUpperCase(),
      url: new URL(url.toString(), location.href).href,
      async: isAsync,
      cancelled: false,
    });
    Reflect.apply(originalOpen, this, [
      method,
      url,
      isAsync,
      username,
      password,
    ]);
  };

  const originalSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (
    body?: Document | XMLHttpRequestBodyInit | null,
  ): void {
    const request = xhrRequests.get(this);
    if (
      !enabled ||
      !request ||
      !isSupportedMethod(request.method) ||
      !isSupportedTarget(request.url, site) ||
      !request.async
    ) {
      if (
        request &&
        isSupportedMethod(request.method) &&
        isSupportedTarget(request.url, site) &&
        !request.async &&
        body !== undefined &&
        body !== null
      ) {
        postSkipped(site, request.method);
      }
      callOriginalSend(originalSend, this, body);
      return;
    }
    if (pendingXhrs.get(this) === request) {
      throw new DOMException(
        "A request is already being inspected.",
        "InvalidStateError",
      );
    }
    if (typeof body !== "string") {
      if (body !== undefined && body !== null) {
        postSkipped(site, request.method);
      }
      callOriginalSend(originalSend, this, body);
      return;
    }
    if (body.length > MAX_NETWORK_BODY_CHARS) {
      postSkipped(site, request.method, "failed-open");
      callOriginalSend(originalSend, this, body);
      return;
    }

    pendingXhrs.set(this, request);
    this.addEventListener(
      "abort",
      () => {
        request.cancelled = true;
        if (pendingXhrs.get(this) === request) pendingXhrs.delete(this);
      },
      { once: true },
    );
    void inspect(body, site, request.method).then((decision) => {
      if (pendingXhrs.get(this) === request) pendingXhrs.delete(this);
      if (
        request.cancelled ||
        xhrRequests.get(this) !== request ||
        this.readyState !== XMLHttpRequest.OPENED
      ) {
        return;
      }
      callOriginalSend(
        originalSend,
        this,
        decision.outcome === "masked" && decision.body !== undefined
          ? decision.body
          : body,
      );
    });
  };

  function inspect(
    body: string,
    requestSite: SiteId,
    method: "POST" | "PUT" | "PATCH",
  ): Promise<MainDecision> {
    const requestId = `${Date.now()}-${++nextRequestId}`;
    return new Promise((resolve) => {
      const timer = window.setTimeout(() => {
        pending.delete(requestId);
        postSkipped(requestSite, method, "failed-open");
        resolve({ outcome: "failed-open" });
      }, INSPECTION_TIMEOUT_MS);
      pending.set(requestId, {
        resolve: (message) =>
          resolve({ outcome: message.outcome, body: message.body }),
        timer,
      });

      const message: NetworkInspectMessage = {
        channel: NETWORK_BRIDGE_CHANNEL,
        type: "inspect",
        requestId,
        site: requestSite,
        method,
        body,
      };
      try {
        window.postMessage(message, location.origin);
      } catch {
        clearTimeout(timer);
        pending.delete(requestId);
        postSkipped(requestSite, method, "failed-open");
        resolve({ outcome: "failed-open" });
      }
    });
  }
}

function postSkipped(
  site: SiteId,
  method: "POST" | "PUT" | "PATCH",
  outcome: "unsupported" | "failed-open" = "unsupported",
): void {
  const message: NetworkSkippedMessage = {
    channel: NETWORK_BRIDGE_CHANNEL,
    type: "skipped",
    site,
    method,
    outcome,
  };
  window.postMessage(message, location.origin);
}

function getRequestMetadata(
  input: RequestInfo | URL,
  init?: RequestInit,
): RequestMetadata | undefined {
  try {
    const inputUrl = input instanceof Request ? input.url : input.toString();
    const url = new URL(inputUrl, location.href);
    const method = (
      init?.method ?? (input instanceof Request ? input.method : "GET")
    ).toUpperCase();
    return { method, url: url.href, async: true, cancelled: false };
  } catch {
    return undefined;
  }
}

function isSupportedTarget(url: string, site: SiteId): boolean {
  try {
    const parsed = new URL(url);
    if (
      parsed.protocol !== "https:" &&
      !(site === "localhost" && parsed.protocol === "http:")
    ) {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    const suffixes: Record<SiteId, readonly string[]> = {
      chatgpt: ["chatgpt.com", "openai.com"],
      claude: ["claude.ai", "anthropic.com"],
      gemini: ["gemini.google.com", "google.com", "googleapis.com"],
      perplexity: ["perplexity.ai"],
      localhost: ["localhost", "127.0.0.1"],
    };
    return suffixes[site].some(
      (suffix) => host === suffix || host.endsWith(`.${suffix}`),
    );
  } catch {
    return false;
  }
}

function isSupportedMethod(method: string): method is "POST" | "PUT" | "PATCH" {
  return method === "POST" || method === "PUT" || method === "PATCH";
}

function isNetworkResult(value: unknown): value is NetworkResultMessage {
  if (!isRecord(value)) return false;
  return (
    value.channel === NETWORK_BRIDGE_CHANNEL &&
    value.type === "result" &&
    typeof value.requestId === "string" &&
    (value.outcome === "clear" ||
      value.outcome === "masked" ||
      value.outcome === "warned" ||
      value.outcome === "audited" ||
      value.outcome === "failed-open" ||
      value.outcome === "unsupported") &&
    (value.body === undefined || typeof value.body === "string") &&
    isSummary(value.summary) &&
    typeof value.durationMs === "number" &&
    Number.isFinite(value.durationMs) &&
    value.durationMs >= 0
  );
}

function callOriginalSend(
  originalSend: typeof XMLHttpRequest.prototype.send,
  xhr: XMLHttpRequest,
  body?: Document | XMLHttpRequestBodyInit | null,
): void {
  Reflect.apply(originalSend, xhr, [body]);
}

function isSummary(value: unknown): boolean {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every(
      (count) =>
        typeof count === "number" && Number.isSafeInteger(count) && count > 0,
    )
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
