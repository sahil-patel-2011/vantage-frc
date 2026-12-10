// Recording entry only. Use the actual Vantage main process, BrowserWindow and
// preload, with an empty disposable profile rather than anyone's desktop data.
/* eslint-disable @typescript-eslint/no-require-imports -- Electron's CommonJS entry must initialize the disposable profile before loading the product's CommonJS main. */
const { app } = require("electron");
const { join, resolve } = require("node:path");
const origin = new URL(process.env.VANTAGE_URL);
const profile = process.env.VANTAGE_FILM_PROFILE;
if (origin.protocol !== "http:" || origin.hostname !== "127.0.0.1" || !origin.port || !profile) {
  throw Error("The film session requires a loopback practice server and a disposable profile.");
}
app.setPath("userData", profile);
app.setPath("sessionData", profile);
// A recording must not register itself as the person's desktop URL handler.
app.setAsDefaultProtocolClient = () => false;
require(join(resolve(__dirname, "../../apps/desktop"), "dist/main.js"));
