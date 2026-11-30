import { handleScanMessage } from "./scan-message";

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const response = handleScanMessage(message);
  if (response) sendResponse(response);
});
