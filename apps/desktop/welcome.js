/* global document, window, location */
const form = document.querySelector("form");
const device = window.vantageDesktop?.device;
const button = form.querySelector("button");
const error = form.querySelector("[role=alert]");
const settings = new URLSearchParams(location.search).get("settings") === "1";
function preview(value) { document.documentElement.style.colorScheme = value === "system" ? "light dark" : value; }
if (settings) {
  document.querySelector("h1").textContent = "Desktop settings";
  form.querySelector("#hardware").hidden = false;
  document.querySelector("#pit").hidden = false;
  document.querySelector("#open-pi").onclick = () => window.vantageDesktop.pi.open();
  button.textContent = "Save settings";
  button.disabled = true;
  device?.read().then(prefs => {
    form.elements.theme.value = prefs.theme;
    form.elements.acceleration.checked = prefs.acceleration;
    preview(prefs.theme); button.disabled = false;
  }).catch(() => { error.textContent = "Couldn’t load desktop settings. Close and reopen this window."; });
}
form.addEventListener("change", () => preview(form.elements.theme.value));
form.addEventListener("submit", async event => {
  event.preventDefault();
  if (button.disabled) return;
  button.disabled = true;
  try {
    const saved = await device?.save({ theme: form.elements.theme.value, setupDone: true, ...(settings ? {acceleration: form.elements.acceleration.checked} : {}) });
    if (!saved?.setupDone) throw new Error();
    await device.continue();
  } catch {
    error.textContent = "Couldn’t save your appearance. Try again.";
    button.disabled = false;
  }
});
