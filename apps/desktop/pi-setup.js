/* global document, window */
const form = document.querySelector("form");
const field = form.elements.password;
const statusLine = document.querySelector("[role=status]");
form.elements.security.onchange = () => {
  const open = form.elements.security.value === "open";
  document.querySelector("#pass").hidden = open;
  field.required = !open; if(open) field.value = "";
};
form.onsubmit = async event => {
  event.preventDefault();
  const button = form.querySelector("button");
  if(button.disabled) return;
  button.disabled = true;
  try {
    const result = await window.vantageDesktop.pi.exportWifi(form.elements.ssid.value, field.value, form.elements.security.value === "open");
    if(result.saved) {field.value="";document.querySelector("#instructions").open=true;}
    statusLine.textContent=result.message;
  } catch { statusLine.textContent="Couldn’t save the file. Check the drive and try again."; }
  finally {button.disabled=false;}
};
