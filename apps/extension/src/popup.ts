import { version } from "@privacyshield/core";

const versionElement = document.querySelector("#version");

if (versionElement) {
  versionElement.textContent = version;
}
