import { handleScanMessage } from "./scan-message";
import {
  NETWORK_AUDIT_KEY,
  NETWORK_AUDIT_LIMIT,
  NETWORK_AUDIT_MESSAGE,
  isNetworkAuditEntry,
  normalizeNetworkAuditEntry,
  parseNetworkAudit,
} from "./network-protocol";

let auditWriteQueue: Promise<void> = Promise.resolve();

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const response = handleScanMessage(message);
  if (response) {
    sendResponse(response);
    return;
  }

  if (!isNetworkAuditMessage(message)) return;
  const entry = normalizeNetworkAuditEntry(message.entry);
  if (!entry || !isNetworkAuditEntry(entry)) {
    sendResponse({ saved: false });
    return;
  }
  const write = auditWriteQueue.then(async () => {
    const stored = await chrome.storage.local.get(NETWORK_AUDIT_KEY);
    const entries = [
      ...parseNetworkAudit(stored[NETWORK_AUDIT_KEY]),
      entry,
    ].slice(-NETWORK_AUDIT_LIMIT);
    await chrome.storage.local.set({ [NETWORK_AUDIT_KEY]: entries });
  });
  auditWriteQueue = write.catch(() => undefined);
  void write.then(
    () => sendResponse({ saved: true }),
    () => sendResponse({ saved: false }),
  );
  return true;
});

function isNetworkAuditMessage(
  value: unknown,
): value is { type: typeof NETWORK_AUDIT_MESSAGE; entry: unknown } {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    "type" in value &&
    value.type === NETWORK_AUDIT_MESSAGE &&
    "entry" in value
  );
}
