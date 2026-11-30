import { version } from "@privacyshield/core";

const versionElement = document.querySelector("#version");

if (versionElement) {
  versionElement.textContent = version;
}

if ("serviceWorker" in navigator) {
  void navigator.serviceWorker.register("/sw.js");
}
