import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeTheme,
  powerMonitor,
  safeStorage,
  screen,
  session,
  shell,
  type IpcMainInvokeEvent,
  type Session,
  type WebContents,
} from "electron";
import { promises as fs } from "node:fs";
import { hostname, totalmem } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runLinkFlow, type LinkState } from "./link";
import {
  cookieMatchesHost,
  isAllowedNavigation,
  isAllowedWhileSignedOut,
  isSessionCookieName,
  parseDeepLinkPath,
  sanitizeAppOrigin,
  shouldOpenExternally,
  stripElectronUserAgent,
} from "./allowlist";
import {
  DEFAULT_WINDOW_STATE,
  MIN_WINDOW_HEIGHT,
  MIN_WINDOW_WIDTH,
  parseWindowState,
  serializeWindowState,
  type WindowState,
} from "./window-state";
import { NET_ERR, offlineReasonFromLoadError, shellWaitlistUrl } from "./shell-copy";
import { UpdateService, type UpdateStatus } from "./update-service";
import { LocalAiService, type LocalAiConfig, type LocalAiStatus } from "./local-ai-service";
import { sealLocalAiConfig, unsealLocalAiConfig } from "./local-ai";
import { isDesktopTheme, readDevicePreferences, saveDevicePreferences } from "./device-preferences";
import { piNetworkProfile } from "./pi-network";

const PARTITION = "persist:vantage";
const DEEP_LINK_SCHEME = "vantage-frc";
const startOrigin = sanitizeAppOrigin(process.env.VANTAGE_URL);
const appHost = new URL(startOrigin).hostname;
app.setName("Vantage");
const preferencesDir = app.getPath("userData");
let devicePrefs = readDevicePreferences(preferencesDir);
const acceleratedAtLaunch = devicePrefs.acceleration;
if (!acceleratedAtLaunch) app.disableHardwareAcceleration();
const mayUseLocalAi = () => acceleratedAtLaunch && devicePrefs.acceleration && app.isHardwareAccelerationEnabled();

const updates = new UpdateService(startOrigin);

// ---------------------------------------------------------------------------
// Local AI (experimental): LM Studio on this computer answers the person's AI requests
// ---------------------------------------------------------------------------

let localAiWindow: BrowserWindow | null = null;

function localAiConfigFile(): string {
  return join(app.getPath("userData"), "local-ai.json");
}

/** The device token is kept with the OS keychain when one is available, never in plain text if it can be helped. */
const keychain = () =>
  safeStorage.isEncryptionAvailable()
    ? {
        seal: (value: string) => safeStorage.encryptString(value).toString("base64"),
        unseal: (sealed: string) => safeStorage.decryptString(Buffer.from(sealed, "base64")),
      }
    : null;

async function readLocalAiConfig(): Promise<Partial<LocalAiConfig> | null> {
  try {
    const raw = JSON.parse(await fs.readFile(localAiConfigFile(), "utf8")) as unknown;
    return unsealLocalAiConfig(raw, keychain()?.unseal ?? null);
  } catch {
    return null;
  }
}

async function writeLocalAiConfig(config: LocalAiConfig): Promise<void> {
  const stored = sealLocalAiConfig(config, keychain()?.seal ?? null);
  await fs.writeFile(localAiConfigFile(), JSON.stringify(stored, null, 2), { encoding: "utf8", mode: 0o600 });
}

async function systemCapacity(): Promise<{ totalMemBytes: number; freeDiskBytes: number | null }> {
  let freeDiskBytes: number | null;
  try {
    const stats = await fs.statfs(app.getPath("home"));
    freeDiskBytes = Number(stats.bavail) * Number(stats.bsize);
  } catch {
    freeDiskBytes = null;
  }
  return { totalMemBytes: totalmem(), freeDiskBytes };
}

/** The approval page, signed in as the app's own session, in a window of its own. */
function openLocalAiApproval(url: string) {
  if (!isAllowedNavigation(url)) return;
  const approval = new BrowserWindow({
    width: 760,
    height: 720,
    title: "Approve Local AI",
    backgroundColor: "#f7f6f2",
    autoHideMenuBar: true,
    webPreferences: { partition: PARTITION, contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  approval.setMenuBarVisibility(false);
  void approval.loadURL(url);
}

const localAi = new LocalAiService({
  origin: startOrigin,
  machineName: hostname() || "Vantage desktop",
  bridgeVersion: `vantage-desktop-local-${app.getVersion()}`,
  fetcher: (input, init) => fetch(input, init),
  readConfig: readLocalAiConfig,
  writeConfig: writeLocalAiConfig,
  system: systemCapacity,
  allowed: mayUseLocalAi,
  openApproval: openLocalAiApproval,
  onStatus: (status: LocalAiStatus) => {
    if (localAiWindow && !localAiWindow.isDestroyed()) localAiWindow.webContents.send("desktop-local-ai:state", status);
  },
});

function openLocalAiWindow() {
  if (localAiWindow && !localAiWindow.isDestroyed()) {
    localAiWindow.focus();
    return;
  }
  localAiWindow = new BrowserWindow({
    width: 600,
    height: 820,
    minWidth: 420,
    minHeight: 560,
    title: "Vantage — Local AI",
    backgroundColor: "#f7f6f2",
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  localAiWindow.setMenuBarVisibility(false);
  localAiWindow.on("closed", () => {
    localAiWindow = null;
  });
  void localAiWindow.loadFile(join(__dirname, "..", "local-ai.html"));
  void localAi.refreshModels();
}

/** Cached session state; refreshed from the cookie jar on every change event. */
let signedIn = false;
let signoutGrace: NodeJS.Timeout | null = null;
let productWindow: BrowserWindow | null = null;
/** Deep-link path waiting for sign-in (or for the window to exist). */
let pendingDeepLinkPath: string | null = null;

function asWindow(win: unknown): BrowserWindow | undefined {
  return win instanceof BrowserWindow ? win : undefined;
}

function mainWindow(): BrowserWindow | undefined {
  return productWindow && !productWindow.isDestroyed() ? productWindow : undefined;
}

function appSession(): Session {
  return session.fromPartition(PARTITION);
}

async function hasSessionCookie(): Promise<boolean> {
  try {
    const cookies = await appSession().cookies.get({});
    return cookies.some(
      (cookie) => isSessionCookieName(cookie.name) && cookieMatchesHost(cookie.domain, appHost),
    );
  } catch {
    return false;
  }
}

function loadShellPage(
  window: BrowserWindow,
  page: "gate.html" | "offline.html" | "update.html" | "welcome.html",
  extra?: Record<string, string>,
) {
  void window.loadFile(join(__dirname, "..", page), {
    query: { origin: startOrigin, ...extra },
  });
}

function loadApp(window: BrowserWindow, path = "/") {
  const url = new URL(path, startOrigin);
  if (!isAllowedNavigation(url.href)) return;
  void window.loadURL(url.href);
}

/**
 * Account gate: signed out → local sign-in screen; signed in → the app (plus any
 * pending deep link).
 *
 * The update gate sits in front of it, but only for a `required` update — one
 * where the web app has declared this shell version unsupported. In that state
 * the product genuinely does not work in this window, so taking the window is
 * telling the truth rather than interrupting. An *overdue* update never gets
 * here: it waits for an idle moment or for quit (see update.ts).
 */
function applyGate(window: BrowserWindow) {
  if (updates.plan().kind === "required") {
    loadShellPage(window, "update.html");
    return;
  }
  if (!devicePrefs.setupDone) { loadShellPage(window, "welcome.html"); return; }
  if (signedIn) {
    const path = pendingDeepLinkPath ?? "/";
    pendingDeepLinkPath = null;
    loadApp(window, path);
  } else {
    loadShellPage(window, "gate.html");
  }
}

function attachNavigationGuards(contents: WebContents) {
  const guard = (href: string) => {
    if (!isAllowedNavigation(href)) {
      if (shouldOpenExternally(href)) void shell.openExternal(href).catch(() => undefined);
      return false;
    }
    if (signedIn || isAllowedWhileSignedOut(href, startOrigin)) return true;
    // Signed-out and headed somewhere gated. Cookie events are async, so re-check the
    // jar before deciding: a just-finished sign-in re-loads the target, otherwise gate.
    void hasSessionCookie().then((present) => {
      signedIn = present;
      const window = asWindow(BrowserWindow.fromWebContents(contents)) ?? mainWindow();
      if (!window) return;
      if (present) void window.loadURL(href);
      else loadShellPage(window, "gate.html");
    });
    return false;
  };

  contents.on("will-navigate", (event, href) => {
    if (!guard(href)) event.preventDefault();
  });
  contents.on("will-redirect", (event, href) => {
    if (!guard(href)) event.preventDefault();
  });
  contents.on("will-attach-webview", (event) => {
    event.preventDefault();
  });
  contents.setWindowOpenHandler(({ url }) => {
    if (isAllowedNavigation(url) && (signedIn || isAllowedWhileSignedOut(url, startOrigin))) {
      return {
        action: "allow",
        overrideBrowserWindowOptions: {
          webPreferences: {
            partition: PARTITION,
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
          },
        },
      };
    }
    if (shouldOpenExternally(url)) void shell.openExternal(url).catch(() => undefined);
    return { action: "deny" };
  });
}

// ---------------------------------------------------------------------------
// Browser-link sign-in (gate.html ⇄ main ⇄ system browser)
// ---------------------------------------------------------------------------

/** One in-flight sign-in attempt; the verifier lives inside runLinkFlow only. */
let linkRun: { id: number; cancelled: boolean; verificationUri: string | null } | null = null;
let linkRunCounter = 0;

/** The link IPC is for the bundled shell pages only — never the hosted app. */
function senderIsShellPage(event: IpcMainInvokeEvent): boolean {
  try {
    if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame) return false;
    const file = fileURLToPath(event.senderFrame.url);
    return ["welcome.html","gate.html","offline.html","update.html","local-ai.html"].some(page => resolve(file)===resolve(__dirname,"..",page));
  } catch {
    return false;
  }
}

function sendLinkState(window: BrowserWindow, state: LinkState) {
  if (!window.isDestroyed()) window.webContents.send("desktop-link:state", state);
}

async function fetchLinkJson(path: string, body: unknown): Promise<{ status: number; json: unknown }> {
  const response = await fetch(new URL(path, startOrigin), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  let json: unknown;
  try {
    json = await response.json();
  } catch {
    json = null;
  }
  return { status: response.status, json };
}

function startLinkFlow(window: BrowserWindow) {
  if (linkRun) linkRun.cancelled = true;
  linkRunCounter += 1;
  const run = { id: linkRunCounter, cancelled: false, verificationUri: null as string | null };
  linkRun = run;

  void runLinkFlow({
    origin: startOrigin,
    machineName: hostname() || "Windows PC",
    desktopVersion: app.getVersion(),
    fetchJson: fetchLinkJson,
    openExternal: (url) => {
      run.verificationUri = url;
      void shell.openExternal(url).catch(() => undefined);
    },
    installCookie: async (details) => {
      const ses = appSession();
      await ses.cookies.set(details);
      await ses.cookies.flushStore().catch(() => undefined);
    },
    onState: (state) => {
      if (linkRun !== run || run.cancelled) return;
      sendLinkState(window, state);
    },
    delay: (ms) => new Promise((resolveDelay) => setTimeout(resolveDelay, ms)),
    isCancelled: () => run.cancelled,
  }).then(async (terminal) => {
    if (linkRun !== run) return;
    if (terminal.phase === "success") {
      // The cookies "changed" listener also flips the gate; this makes it
      // immediate instead of waiting on the event round-trip.
      signedIn = await hasSessionCookie();
      if (signedIn) applyGate(window);
    }
  });
}

/** The hosted app may only ask to OPEN the Local AI window; every setting stays on the local page. */
function senderIsAppOrShell(event: IpcMainInvokeEvent): boolean {
  if (senderIsShellPage(event)) return true;
  try {
    if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame) return false;
    const url = event.senderFrame.url;
    return typeof url === "string" && new URL(url).origin === new URL(startOrigin).origin;
  } catch {
    return false;
  }
}

function installLocalAiIpc() {
  ipcMain.handle("desktop-local-ai:starter", event => {
    if (!signedIn || !senderIsAppOrShell(event) || mainWindow()?.webContents !== event.sender || !mainWindow()?.isFocused() || powerMonitor.isOnBatteryPower()) return null;
    return localAi.starterIdea();
  });
  ipcMain.handle("desktop-local-ai:open", (event) => {
    if (!senderIsAppOrShell(event)) return;
    openLocalAiWindow();
  });
  ipcMain.handle("desktop-local-ai:status", (event) => (senderIsShellPage(event) ? localAi.status() : null));
  ipcMain.handle("desktop-local-ai:refresh", (event) => (senderIsShellPage(event) ? localAi.refreshModels() : null));
  ipcMain.handle("desktop-local-ai:set-model", (event, model: unknown) =>
    senderIsShellPage(event) && typeof model === "string" ? localAi.setModel(model) : null);
  ipcMain.handle("desktop-local-ai:set-base-url", (event, url: unknown) =>
    senderIsShellPage(event) && typeof url === "string" ? localAi.setBaseUrl(url) : null);
  ipcMain.handle("desktop-local-ai:pair", (event) => (senderIsShellPage(event) ? localAi.pair() : null));
  ipcMain.handle("desktop-local-ai:cancel-pairing", (event) => (senderIsShellPage(event) ? localAi.cancelPairing() : null));
  ipcMain.handle("desktop-local-ai:unpair", (event) => (senderIsShellPage(event) ? localAi.unpair() : null));
  ipcMain.handle("desktop-local-ai:set-enabled", (event, enabled: unknown) =>
    senderIsShellPage(event) ? localAi.setEnabled(enabled === true) : null);
}

function installShellIpc() {
  ipcMain.handle("desktop-session:cleanup", (event, begin:unknown) => {
    if (!senderIsAppOrShell(event) || event.sender!==mainWindow()?.webContents) return;
    if(signoutGrace)clearTimeout(signoutGrace);
    signoutGrace=null;
    if(begin===true && signedIn) {
      signoutGrace=setTimeout(()=>{signoutGrace=null;const win=mainWindow();if(win && !signedIn)applyGate(win);},10_000);
    }else if(!signedIn && mainWindow())applyGate(mainWindow()!);
  });
  let piWindow:BrowserWindow|null=null;
  const openPi=()=>{
    if(piWindow && !piWindow.isDestroyed()){piWindow.focus();return;}
    piWindow=new BrowserWindow({width:620,height:740,title:"Pit TV connection",autoHideMenuBar:true,
      webPreferences:{preload:join(__dirname,"preload.js"),contextIsolation:true,nodeIntegration:false,sandbox:true}});
    piWindow.on("closed",()=>{piWindow=null;});
    void piWindow.loadFile(join(__dirname,"..","pi-setup.html"));
  };
  ipcMain.handle("desktop-pi:open",event=>{if(senderIsShellPage(event) || (senderIsAppOrShell(event) && event.sender===mainWindow()?.webContents))openPi();});
  ipcMain.handle("desktop-pi:export",async(event,ssid:unknown,password:unknown,open:unknown)=>{
    if(!piWindow || event.senderFrame!==piWindow.webContents.mainFrame || event.sender!==piWindow.webContents ||
        fileURLToPath(event.senderFrame.url)!==resolve(__dirname,"..","pi-setup.html"))return {saved:false,message:"Open Pit TV connection in the desktop app."};
    let profile:string;
    try {profile=piNetworkProfile(ssid,password,open);}catch(error){return {saved:false,message:error instanceof Error?error.message:"Check the Wi-Fi details."};}
    const result=await dialog.showSaveDialog(piWindow,{title:"Save the Wi-Fi profile to your USB drive",defaultPath:"vantage-pit.nmconnection",filters:[{name:"NetworkManager profile",extensions:["nmconnection"]}]});
    if(result.canceled || !result.filePath)return {saved:false,message:"Nothing saved."};
    try {await fs.writeFile(result.filePath,profile,{encoding:"utf8",mode:0o600,flag:"wx"});}
    catch{return {saved:false,message:"Choose a new file on a writable drive. An existing profile was not overwritten."};}
    return {saved:true,message:"Profile saved. Follow the steps below on the Pi."};
  });
  const status = () => ({ ...devicePrefs, accelerationActive: app.isHardwareAccelerationEnabled(), restartNeeded: devicePrefs.acceleration !== acceleratedAtLaunch });
  ipcMain.handle("desktop-device:read", event => senderIsAppOrShell(event) ? status() : null);
  ipcMain.handle("desktop-device:save", (event, patch: unknown) => {
    if (!senderIsAppOrShell(event) || !patch || typeof patch !== "object") return null;
    const next = { ...devicePrefs };
    if ("theme" in patch && isDesktopTheme(patch.theme)) next.theme = patch.theme;
    if ("acceleration" in patch && typeof patch.acceleration === "boolean") next.acceleration = patch.acceleration;
    if ("setupDone" in patch && patch.setupDone === true && senderIsShellPage(event)) next.setupDone = true;
    saveDevicePreferences(preferencesDir, next);
    devicePrefs = next;
    nativeTheme.themeSource = next.theme;
    if (!next.acceleration) localAi.stop();
    return status();
  });
  ipcMain.handle("desktop-device:continue", event => {
    if (!senderIsShellPage(event) || !devicePrefs.setupDone) return;
    const win=BrowserWindow.fromWebContents(event.sender);
    if(win && win===mainWindow()) applyGate(win);
    else win?.close();
  });
  ipcMain.handle("desktop-shell:retry", (event) => {
    if (!senderIsShellPage(event)) return;
    const window = asWindow(BrowserWindow.fromWebContents(event.sender)) ?? mainWindow();
    if (window) applyGate(window);
  });
}

function installLinkIpc() {
  ipcMain.handle("desktop-link:start", (event) => {
    if (!senderIsShellPage(event)) return;
    const window = asWindow(BrowserWindow.fromWebContents(event.sender)) ?? mainWindow();
    if (window) startLinkFlow(window);
  });
  ipcMain.handle("desktop-link:cancel", (event) => {
    if (!senderIsShellPage(event)) return;
    if (linkRun) linkRun.cancelled = true;
    const window = asWindow(BrowserWindow.fromWebContents(event.sender)) ?? mainWindow();
    if (window) sendLinkState(window, { phase: "idle" });
  });
  ipcMain.handle("desktop-link:open-approval", (event) => {
    if (!senderIsShellPage(event)) return;
    // Only the URL the active flow already validated against the app origin.
    const uri = linkRun && !linkRun.cancelled ? linkRun.verificationUri : null;
    if (uri) void shell.openExternal(uri).catch(() => undefined);
  });
  ipcMain.handle("desktop-link:open-site", (event) => {
    if (!senderIsShellPage(event)) return;
    void shell.openExternal(startOrigin).catch(() => undefined);
  });
  ipcMain.handle("desktop-link:open-waitlist", (event) => {
    if (!senderIsShellPage(event)) return;
    void shell.openExternal(shellWaitlistUrl(startOrigin)).catch(() => undefined);
  });
}

// ---------------------------------------------------------------------------
// Update IPC (update.html ⇄ main)
// ---------------------------------------------------------------------------

/**
 * Same rule as the sign-in bridge: only the bundled file:// pages may drive
 * this. The hosted web app shares the preload, and a page that could ask the
 * shell to run an installer would be a remote-code-execution hole.
 */
function installUpdateIpc() {
  ipcMain.handle("desktop-update:status", (event) => {
    if (!senderIsShellPage(event)) return null;
    return updates.status();
  });
  ipcMain.handle("desktop-update:check", async (event) => {
    if (!senderIsShellPage(event)) return null;
    await updates.check();
    return updates.status();
  });
  ipcMain.handle("desktop-update:install", async (event) => {
    if (!senderIsShellPage(event)) return false;
    return updates.maybeInstall(true);
  });
  ipcMain.handle("desktop-update:open-download", (event) => {
    if (!senderIsShellPage(event)) return;
    void updates.openDownloadPage();
  });
  ipcMain.handle("desktop-update:defer", async (event) => {
    if (!senderIsShellPage(event)) return null;
    await updates.defer();
    return updates.status();
  });
}

function broadcastUpdateStatus(status: UpdateStatus) {
  const window = mainWindow();
  if (!window || window.isDestroyed()) return;
  window.webContents.send("desktop-update:state", status);
  // A newly-discovered *required* update takes the window — but not out from
  // under a focused match-day screen. When it cannot, the gate simply applies at
  // the next navigation or the next launch.
  const onShellPage = window.webContents.getURL().startsWith("file:");
  if (status.plan.kind === "required" && !onShellPage && updates.canInterruptNow()) {
    applyGate(window);
  }
}

// ---------------------------------------------------------------------------
// Window state persistence
// ---------------------------------------------------------------------------

function windowStateFile(): string {
  return join(app.getPath("userData"), "window-state.json");
}

async function readWindowState(): Promise<WindowState> {
  let raw: string | undefined;
  try {
    raw = await fs.readFile(windowStateFile(), "utf8");
  } catch {
    raw = undefined;
  }
  const displays = screen.getAllDisplays().map((display) => display.workArea);
  return parseWindowState(raw, displays);
}

function captureWindowState(window: BrowserWindow): WindowState {
  if (window.isMaximized() || window.isFullScreen()) {
    // Persist the last normal bounds so un-maximizing later is sane.
    const normal = window.getNormalBounds();
    return { ...normal, maximized: true };
  }
  const bounds = window.getBounds();
  return { ...bounds };
}

function persistWindowState(window: BrowserWindow) {
  try {
    const state = captureWindowState(window);
    void fs.writeFile(windowStateFile(), serializeWindowState(state), "utf8").catch(() => undefined);
  } catch {
    // Never let state persistence break the shell.
  }
}

function trackWindowState(window: BrowserWindow) {
  let timer: NodeJS.Timeout | undefined;
  const debounced = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => persistWindowState(window), 500);
  };
  window.on("resize", debounced);
  window.on("move", debounced);
  window.on("close", () => {
    if (timer) clearTimeout(timer);
    persistWindowState(window);
  });
}

// ---------------------------------------------------------------------------
// Window + menu
// ---------------------------------------------------------------------------

async function createWindow() {
  const state = await readWindowState().catch(() => ({ ...DEFAULT_WINDOW_STATE }));
  const window = new BrowserWindow({
    width: state.width,
    height: state.height,
    ...(state.x !== undefined && state.y !== undefined ? { x: state.x, y: state.y } : {}),
    minWidth: MIN_WINDOW_WIDTH,
    minHeight: MIN_WINDOW_HEIGHT,
    title: "Vantage",
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#111113" : "#f5f5f7",
    // No menu bar: Vantage is an application, not a browser. Alt must not reveal one.
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, "preload.js"),
      partition: PARTITION,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  });
  productWindow = window;
  window.on("closed", () => { if (productWindow === window) productWindow = null; });
  if (state.maximized) window.maximize();
  window.setMenuBarVisibility(false);
  installShortcuts(window);
  trackWindowState(window);

  window.webContents.session.setPermissionRequestHandler((_contents, permission, callback) => {
    callback(
      permission === "media" ||
        permission === "notifications" ||
        permission === "clipboard-sanitized-write" ||
        permission === "clipboard-read",
    );
  });

  window.webContents.on("did-fail-load", (_event, errorCode, _errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === NET_ERR.ABORTED) return;
    if (typeof validatedURL === "string" && validatedURL.startsWith("file:")) return;
    // A main-frame failure on the app origin while we are online is the shape a
    // deploy-under-us takes: the document the window held no longer resolves.
    // Let the updater try one hard reload before falling back to the offline
    // screen, so a stale page heals itself instead of looking like no network.
    if (typeof validatedURL === "string" && validatedURL.startsWith(startOrigin)) {
      if (updates.noteBrokenPage()) return;
    }
    loadShellPage(window, "offline.html", { reason: offlineReasonFromLoadError(errorCode, startOrigin) });
  });

  updates.trackWindow(window);
  // Each full load of the web app is a known release; only a newer one is offered.
  window.webContents.on("did-finish-load", () => {
    if (window.webContents.getURL().startsWith(startOrigin)) updates.noteWebPageLoaded();
  });
  signedIn = await hasSessionCookie();
  applyGate(window);
  return window;
}

/** Reload semantics: local shell pages retry the app; app pages just reload. */
function reloadCurrent(win: unknown, ignoreCache = false) {
  const window = asWindow(win) ?? mainWindow();
  if (!window) return;
  const current = window.webContents.getURL();
  if (!current || current.startsWith("file:")) {
    applyGate(window);
    return;
  }
  if (ignoreCache) window.webContents.reloadIgnoringCache();
  else window.webContents.reload();
}

function openPath(window: BrowserWindow, path: string) {
  if (!signedIn || !devicePrefs.setupDone) {
    pendingDeepLinkPath = path;
    applyGate(window);
    return;
  }
  loadApp(window, path);
}

/**
 * Vantage ships as an application, not a browser around a website: there is no
 * File/Edit/View menu bar. Removing the menu also removes the accelerators those
 * roles registered, so the shell-level shortcuts (reload, zoom, history, F11)
 * are re-bound in installShortcuts. Clipboard/undo keys keep working natively
 * in the renderer on Windows/Linux; only macOS needs them re-bound.
 */
function installMenu() {
  Menu.setApplicationMenu(null);
}

/**
 * Re-bind the shortcuts the removed menu used to own.
 *
 * Editing keys (copy/cut/paste/select-all/undo/redo) are re-bound on macOS
 * ONLY: without an application menu, Chromium on macOS drops them, but on
 * Windows/Linux the renderer handles them natively — and intercepting them
 * here would preventDefault the keydown before the page ever sees it,
 * breaking in-app editors (chat, playbook, code views) that implement their
 * own copy/undo behavior on those same keys.
 */
function installShortcuts(window: BrowserWindow) {
  const contents = window.webContents;
  contents.on("before-input-event", (event, input) => {
    if (input.type !== "keyDown") return;
    const mod = process.platform === "darwin" ? input.meta : input.control;
    const key = input.key.toLowerCase();
    const handled = () => event.preventDefault();

    if (mod && !input.alt) {
      if (key === "," && devicePrefs.setupDone) {
        handled();
        const prefs=new BrowserWindow({parent:window,modal:true,width:520,height:560,autoHideMenuBar:true,
          webPreferences:{preload:join(__dirname,"preload.js"),sandbox:true,contextIsolation:true,nodeIntegration:false}});
        loadShellPage(prefs,"welcome.html",{settings:"1"});return;
      }
      if (process.platform === "darwin") {
        // Clipboard + undo: these are the ones that silently break on macOS
        // once the application menu is gone.
        if (key === "c" && !input.shift) return handled(), contents.copy();
        if (key === "x" && !input.shift) return handled(), contents.cut();
        if (key === "v" && !input.shift) return handled(), contents.paste();
        if (key === "a" && !input.shift) return handled(), contents.selectAll();
        if (key === "z" && !input.shift) return handled(), contents.undo();
        if ((key === "z" && input.shift) || key === "y") return handled(), contents.redo();
      }
      if (key === "r") return handled(), reloadCurrent(window, input.shift);
      if (key === "0") return handled(), void contents.setZoomLevel(0);
      if (key === "=" || key === "+") return handled(), void contents.setZoomLevel(contents.getZoomLevel() + 0.5);
      if (key === "-") return handled(), void contents.setZoomLevel(contents.getZoomLevel() - 0.5);
      if (key === "l" && input.shift) return handled(), openLocalAiWindow();
      if (key === "o" && input.shift) {
        const href = contents.getURL() || startOrigin;
        if (shouldOpenExternally(href) && isAllowedNavigation(href)) void shell.openExternal(href);
        return handled();
      }
    }
    if (input.alt && !mod) {
      if (key === "arrowleft" && contents.navigationHistory.canGoBack()) {
        return handled(), contents.navigationHistory.goBack();
      }
      if (key === "arrowright" && contents.navigationHistory.canGoForward()) {
        return handled(), contents.navigationHistory.goForward();
      }
      if (key === "home") return handled(), openPath(window, "/");
    }
    if (key === "f11") return handled(), window.setFullScreen(!window.isFullScreen());
  });
}

// ---------------------------------------------------------------------------
// Deep links (vantage-frc://open/<path>)
// ---------------------------------------------------------------------------

function registerDeepLinkScheme() {
  if (process.defaultApp) {
    // Dev: `electron .` needs the app path baked into the registration.
    const appPath = process.argv[1];
    if (appPath) {
      app.setAsDefaultProtocolClient(DEEP_LINK_SCHEME, process.execPath, [resolve(appPath)]);
    }
  } else {
    app.setAsDefaultProtocolClient(DEEP_LINK_SCHEME);
  }
}

function handleDeepLink(raw: string) {
  const path = parseDeepLinkPath(raw);
  if (!path) return;
  const window = mainWindow();
  if (!window) {
    pendingDeepLinkPath = path;
    return;
  }
  if (window.isMinimized()) window.restore();
  window.focus();
  openPath(window, path);
}

function deepLinkFromArgv(argv: string[]): string | undefined {
  return argv.find((arg) => arg.startsWith(`${DEEP_LINK_SCHEME}://`));
}

// ---------------------------------------------------------------------------
// App lifecycle
// ---------------------------------------------------------------------------

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", (_event, argv) => {
    const existing = mainWindow();
    if (existing) {
      if (existing.isMinimized()) existing.restore();
      existing.focus();
    }
    const link = deepLinkFromArgv(argv);
    if (link) handleDeepLink(link);
  });

  // macOS deep links (harmless on Windows).
  app.on("open-url", (event, url) => {
    event.preventDefault();
    handleDeepLink(url);
  });

  app.on("web-contents-created", (_event, contents) => {
    attachNavigationGuards(contents);
  });

  app.whenReady().then(async () => {
    app.setAppUserModelId("app.vantage.frc");
    nativeTheme.themeSource = devicePrefs.theme;
    registerDeepLinkScheme();

    const ses = appSession();
    ses.setUserAgent(stripElectronUserAgent(ses.getUserAgent()));
    ses.setPermissionCheckHandler((_webContents, permission) => {
      return (
        permission === "media" ||
        permission === "notifications" ||
        permission === "clipboard-sanitized-write" ||
        permission === "clipboard-read"
      );
    });

    // Keep the gate in sync with sign-in / sign-out without polling.
    ses.cookies.on("changed", (_event, cookie) => {
      if (!isSessionCookieName(cookie.name) || !cookieMatchesHost(cookie.domain, appHost)) return;
      void hasSessionCookie().then((present) => {
        const wasSignedIn = signedIn;
        signedIn = present;
        const window = mainWindow();
        if (!window) return;
        const current = window.webContents.getURL();
        // Signed in while sitting on the local gate → enter the app.
        if (!wasSignedIn && present && current.startsWith("file:")) applyGate(window);
        // Signed out (cookie cleared) while inside the app → back to the gate.
        if (wasSignedIn && !present) {
          pendingDeepLinkPath = null;
          if (linkRun) linkRun.cancelled = true;
          void localAi.unpair().catch(() => localAi.stop());
          if (!signoutGrace) applyGate(window);
        }
      });
    });

    installMenu();
    installShellIpc();
    installLinkIpc();
    installUpdateIpc();
    installLocalAiIpc();
    void localAi.start();
    updates.watchSession(ses);
    void updates.start(broadcastUpdateStatus);

    const link = deepLinkFromArgv(process.argv);
    if (link) {
      const path = parseDeepLinkPath(link);
      if (path) pendingDeepLinkPath = path;
    }

    await createWindow();
    app.on("activate", () => {
      if (!mainWindow()) void createWindow();
    });
  });

  /**
   * The safe install moment. The user has already decided the session is over,
   * so replacing the binary now interrupts nothing — this is the path that
   * actually delivers "updated within two days" for a team that shuts the
   * laptop at the end of a build night, without ever risking a restart during
   * a match. The installer is detached, so it outlives this process and
   * relaunches Vantage itself.
   */
  app.on("before-quit", () => {
    localAi.stop();
    updates.stop();
    updates.installOnQuit();
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}
