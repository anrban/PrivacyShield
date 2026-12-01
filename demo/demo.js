const form = document.querySelector("#demo-form");
const result = document.querySelector("#result");

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  result.textContent = "Loading the fixed local mock response…";
  try {
    const response = await fetch("/mock-response");
    if (!response.ok) throw new Error("Local mock response is unavailable.");
    const payload = await response.json();
    result.textContent = payload.message;
  } catch {
    result.textContent =
      "The fixed local response could not be loaded. No prompt was transmitted.";
  }
});
