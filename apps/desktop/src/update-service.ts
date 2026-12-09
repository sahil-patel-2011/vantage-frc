/**
 * The IO half of desktop updating. Every decision lives in `update.ts` (pure,
 * unit-tested); this file only fetches, hashes, writes, and spawns.
 *
 * What it actually updates, and what it deliberately does not:
 *
 *  - **The hosted web app** is not downloaded. It is a website; a deploy lands
 *    when the page reloads. `noteAssetStatus` + `maybeReloadWeb` do that, and
 *    they are the part that fires for almost every real "the web app updated"
 *    event.
 *  - **The shell binary** — allowlist, deep links, preload bridge, Chromium — is
 *    the only thing fetched, because it is the only thing a reload cannot fix.
 *
 * Trust model, stated rather than implied: these builds are **unsigned**
 * (`signAndEditExecutable: false`, no Authenticode cert). So the chain is TLS to
 * an allowlisted host plus a SHA-256 from the manifest, checked before the file
 * is ever executed. That is strictly weaker than a signed installer — anyone who
 * can serve both the manifest and the asset over a trusted host could serve a
 * different build. It is the strongest thing available without certificates, and
 * `electron-updater` would be no stronger here for the same reason.
 */
import { app, BrowserWindow, dialog, net, shell, type Session } from "electron";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createWriteStream, promises as fs } from "node:fs";
import { basename, join } from "node:path";
import { pipeline } from "node:stream/promises";
import { studentUpdateError } from "./shell-copy";
import {
  CHECK_INTERVAL_MS,
  FIRST_CHECK_DELAY_MS,
  decideUpdate,
  decideWebReleasePrompt,
  installWindow,
  isLiveOpsUrl,
  isStaleAssetRequest,
  manifestUrlForRepo,
  parseManifest,
  parseWebRelease,
  shouldInstallOnQuit,
  shouldReloadWeb,
  type ReleaseManifest,
  type UpdatePlan,
  type UpdateState,
  type WebRelease,
  WEB_RELEASE_CHECK_MS,
  WEB_RELEASE_LATER_MS,
  webReleaseDetail,
} from "./update";

const REPO = "sahil-patel-2011/vantage-frc";
const STATE_FILE = "update-state.json";
const DOWNLOAD_DIR = "updates";
/** A shell that cannot even reach the manifest should not spin on it. */
const FETCH_TIMEOUT_MS = 20_000;
/** Guardrail against a manifest pointing at something enormous. */
const MAX_INSTALLER_BYTES = 400 * 1024 * 1024;
/** One self-heal reload per this window, so a down server cannot become a loop. */
const HEAL_COOLDOWN_MS = 2 * 60 * 1000;

export type UpdateStatus = {
  currentVersion: string;
  plan: UpdatePlan;
  manifest: ReleaseManifest | null;
  downloadReady: boolean;
  downloading: boolean;
  portable: boolean;
  lastError: string | null;
};

/**
 * electron-builder's portable target sets this. A portable .exe has no
 * installer to re-run in place, so it is told, never restarted.
 */
function isPortableBuild(): boolean {
  // A Mac build is not signed with an Apple Developer ID, so it is never replaced in place
  // either: like the portable .exe it is told about the new version and opens the download.
  return Boolean(process.env.PORTABLE_EXECUTABLE_FILE) || process.platform === "darwin";
}

export class UpdateService {
  private readonly origin: string;
  private manifest: ReleaseManifest | null = null;
  private state: UpdateState = {};
  private downloadedPath: string | null = null;
  private downloading = false;
  private lastError: string | null = null;
  private lastInputAt = Date.now();
  private staleAssetSeen = false;
  private timers: NodeJS.Timeout[] = [];
  private installing = false;
  private lastHealAt = 0;
  private onChange: (status: UpdateStatus) => void = () => undefined;
  /** The web release the open page was loaded from; null until the first answer. */
  private webReleaseLoaded: string | null = null;
  private webReleaseDismissed: { id: string; until: number } | null = null;
  private webReleasePromptOpen = false;
  private binaryPromptOpen = false;
  private checking = false;
  private webReleaseLoadSeq = 0;
  private webReleaseLoadPending = false;

  constructor(origin: string) {
    this.origin = origin;
  }

  // -------------------------------------------------------------------------
  // Lifecycle
  // -------------------------------------------------------------------------

  async start(onChange: (status: UpdateStatus) => void) {
    this.onChange = onChange;
    this.state = await this.readState();
    this.timers.push(setTimeout(() => void this.check(), FIRST_CHECK_DELAY_MS));
    this.timers.push(setInterval(() => void this.check(), CHECK_INTERVAL_MS));
    // The install window is a *moment*, not an event — poll for it rather than
    // hoping a blur or an idle timer lines up with the deadline.
    this.timers.push(setInterval(() => void this.maybeInstall(), 60_000));
    this.timers.push(setInterval(() => void this.offerBinaryUpdate(), 60_000));
    this.timers.push(setInterval(() => this.maybeReloadWeb(), 60_000));
    this.timers.push(setTimeout(() => void this.checkWebRelease(), 15_000));
    this.timers.push(setInterval(() => void this.checkWebRelease(), WEB_RELEASE_CHECK_MS));
  }

  // -------------------------------------------------------------------------
  // Web release: ask, with what changed, before switching to a new deploy
  // -------------------------------------------------------------------------

  private async fetchWebRelease(): Promise<WebRelease | null> {
    try {
      const response = await net.fetch(new URL("/api/web-release", this.origin).toString(), {
        cache: "no-store",
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!response.ok) return null;
      return parseWebRelease(await response.json());
    } catch {
      return null;
    }
  }

  /** Remember the release a freshly loaded page belongs to, so it is never offered again. */
  noteWebPageLoaded() {
    // Only the newest page load may set the baseline: an older answer still in flight, or a
    // check that runs in between, must not stamp the wrong release on this page.
    const load = ++this.webReleaseLoadSeq;
    this.webReleaseLoaded = null;
    this.webReleaseLoadPending = true;
    void this.fetchWebRelease().then((release) => {
      if (load !== this.webReleaseLoadSeq) return;
      this.webReleaseLoadPending = false;
      if (release) this.webReleaseLoaded = release.id;
    });
  }

  async checkWebRelease(): Promise<boolean> {
    if (this.webReleasePromptOpen || this.webReleaseLoadPending) return false;
    const window = BrowserWindow.getAllWindows()[0];
    if (!window || window.isDestroyed()) return false;
    const latest = await this.fetchWebRelease();
    if (!latest) return false;
    if (this.webReleaseLoaded === null) {
      // No baseline yet (the page-load answer failed): take this one, unless a newer load began.
      if (!this.webReleaseLoadPending) this.webReleaseLoaded = latest.id;
      return false;
    }
    const decision = decideWebReleasePrompt({
      loadedId: this.webReleaseLoaded,
      latest,
      dismissedId: this.webReleaseDismissed?.id ?? null,
      dismissedUntil: this.webReleaseDismissed?.until ?? null,
      now: Date.now(),
      currentUrl: window.webContents.getURL(),
      windowFocused: window.isFocused(),
    });
    if (decision !== "prompt") return false;
    this.webReleasePromptOpen = true;
    try {
      const { response } = await dialog.showMessageBox(window, {
        type: "info",
        title: "Vantage has been updated",
        message: latest.headline,
        detail: webReleaseDetail(latest),
        buttons: ["Update now", "Later"],
        defaultId: 0,
        cancelId: 1,
        noLink: true,
      });
      if (response === 0) {
        this.webReleaseLoaded = latest.id;
        this.webReleaseDismissed = null;
        this.staleAssetSeen = false;
        window.webContents.reloadIgnoringCache();
        return true;
      }
      this.webReleaseDismissed = { id: latest.id, until: Date.now() + WEB_RELEASE_LATER_MS };
      return false;
    } finally {
      this.webReleasePromptOpen = false;
    }
  }

  stop() {
    for (const timer of this.timers) clearTimeout(timer as NodeJS.Timeout);
    for (const timer of this.timers) clearInterval(timer as NodeJS.Timeout);
    this.timers = [];
  }

  /** Keyboard/pointer activity in the window resets the idle clock. */
  trackWindow(window: BrowserWindow) {
    const touch = () => {
      this.lastInputAt = Date.now();
    };
    window.webContents.on("input-event", touch);
    window.on("focus", touch);
    window.webContents.on("did-navigate", touch);
    window.webContents.on("did-navigate-in-page", touch);
  }

  /**
   * A 404 on a content-hashed `/_next/static/` chunk means the build this page
   * was rendered from is gone from the origin — i.e. the web app deployed under
   * us. That is the signal to reload, once it is safe to.
   */
  watchSession(session: Session) {
    session.webRequest.onCompleted({ urls: [`${this.origin}/_next/static/*`] }, (details) => {
      if (isStaleAssetRequest(details.url, details.statusCode)) this.staleAssetSeen = true;
    });
  }

  // -------------------------------------------------------------------------
  // Status
  // -------------------------------------------------------------------------

  private currentVersion(): string {
    return app.getVersion();
  }

  plan(): UpdatePlan {
    return decideUpdate({
      currentVersion: this.currentVersion(),
      manifest: this.manifest,
      now: Date.now(),
      state: this.state,
    });
  }

  status(): UpdateStatus {
    return {
      currentVersion: this.currentVersion(),
      plan: this.plan(),
      manifest: this.manifest,
      downloadReady: this.downloadedPath !== null,
      downloading: this.downloading,
      portable: isPortableBuild(),
      lastError: studentUpdateError(this.lastError),
    };
  }

  private emit() {
    try {
      this.onChange(this.status());
    } catch {
      // A broken listener must never take the shell down.
    }
  }

  // -------------------------------------------------------------------------
  // Manifest
  // -------------------------------------------------------------------------

  private async fetchJson(url: string): Promise<unknown> {
    const response = await net.fetch(url, {
      cache: "no-store",
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`${response.status}`);
    return (await response.json()) as unknown;
  }

  /**
   * The web app gets first say, because it is the thing that knows which shell
   * versions it still supports (`minimumVersion`). A 404 or 503 means no
   * manifest from the app — the GitHub release asset is the fallback, so a
   * shell still updates when the app origin cannot see GitHub.
   */
  async check(): Promise<void> {
    if (this.installing || this.checking) return;
    this.checking = true;
    try { await this.checkSources(); } finally { this.checking = false; }
  }

  private async offerBinaryUpdate() {
    const manifest = this.manifest;
    const window = BrowserWindow.getFocusedWindow();
    if (!app.isPackaged || !manifest || !window || window.isDestroyed() || this.installing ||
        this.binaryPromptOpen || this.webReleasePromptOpen || this.plan().kind === "none" ||
        (!isPortableBuild() && !this.downloadedPath) ||
        (this.state.deferredVersion === manifest.version && (this.state.deferredUntil ?? 0) > Date.now())) return;
    const page = window.webContents.getURL();
    if (!page.startsWith(`${this.origin}/`) || isLiveOpsUrl(page)) return;
    this.binaryPromptOpen = true;
    try {
      const { response } = await dialog.showMessageBox(window, {
        type: "info", message: `Vantage ${manifest.version} is ready`,
        detail: manifest.releaseNotes?.headline || "A new desktop version is available.",
        buttons: [isPortableBuild() ? "Download update" : "Update and restart", "Later"], cancelId: 1, defaultId: 0,
      });
      if (this.manifest?.version !== manifest.version) return;
      if (response === 1) await this.defer();
      else if (isPortableBuild()) { await this.openDownloadPage(); await this.defer(); }
      else await this.maybeInstall(true);
    } finally { this.binaryPromptOpen = false; }
  }

  private async checkSources(): Promise<void> {
    const sources = [`${this.origin}/api/desktop/release`, manifestUrlForRepo(REPO)];
    for (const source of sources) {
      try {
        const manifest = parseManifest(await this.fetchJson(source));
        if (!manifest) continue;
        this.applyManifest(manifest);
        this.lastError = null;
        this.emit();
        await this.maybeDownload();
        await this.offerBinaryUpdate();
        await this.maybeInstall();
        return;
      } catch (error) {
        this.lastError = error instanceof Error ? error.message : String(error);
      }
    }
    this.emit();
  }

  private applyManifest(manifest: ReleaseManifest) {
    const changed = this.manifest?.version !== manifest.version;
    this.manifest = manifest;
    if (changed) {
      // A new version resets both the two-day clock and any stale download.
      if (this.state.version !== manifest.version) this.state = { version: manifest.version, firstSeenAt: Date.now() };
      this.downloadedPath = null;
      void this.writeState();
    } else if (!this.state.firstSeenAt) {
      this.state = { ...this.state, firstSeenAt: Date.now() };
      void this.writeState();
    }
  }

  // -------------------------------------------------------------------------
  // Download + verify
  // -------------------------------------------------------------------------

  private downloadDir(): string {
    return join(app.getPath("userData"), DOWNLOAD_DIR);
  }

  private async maybeDownload(): Promise<void> {
    const manifest = this.manifest;
    if (!manifest || this.downloading || this.downloadedPath) return;
    if (this.plan().kind === "none") return;
    // Nothing to run in place; the portable build is told, not updated.
    if (isPortableBuild()) return;

    this.downloading = true;
    this.emit();
    try {
      const dir = join(this.downloadDir(), manifest.version);
      await fs.mkdir(dir, { recursive: true });
      const name = basename(new URL(manifest.url).pathname) || "Vantage-setup.exe";
      const target = join(dir, name.replace(/[^A-Za-z0-9._-]/g, "_"));

      const existing = await this.digestOf(target).catch(() => null);
      if (existing === manifest.sha256) {
        this.downloadedPath = target;
        return;
      }

      const response = await net.fetch(manifest.url, {
        cache: "no-store",
        signal: AbortSignal.timeout(10 * 60 * 1000),
      });
      if (!response.ok || !response.body) throw new Error(`download ${response.status}`);
      const declared = Number(response.headers.get("content-length") ?? 0);
      if (declared > MAX_INSTALLER_BYTES) throw new Error("installer too large");

      const partial = `${target}.part`;
      await pipeline(response.body as unknown as NodeJS.ReadableStream, createWriteStream(partial));

      const digest = await this.digestOf(partial);
      if (digest !== manifest.sha256) {
        await fs.rm(partial, { force: true });
        throw new Error("digest mismatch");
      }
      await fs.rename(partial, target);
      this.downloadedPath = target;
      this.lastError = null;
    } catch (error) {
      this.lastError = error instanceof Error ? error.message : String(error);
    } finally {
      this.downloading = false;
      this.emit();
    }
  }

  private async digestOf(path: string): Promise<string> {
    const hash = createHash("sha256");
    const handle = await fs.open(path, "r");
    try {
      const stream = handle.createReadStream();
      for await (const chunk of stream) hash.update(chunk as Buffer);
    } finally {
      await handle.close();
    }
    return hash.digest("hex");
  }

  // -------------------------------------------------------------------------
  // Install
  // -------------------------------------------------------------------------

  private context(userRequested: boolean) {
    const window = BrowserWindow.getAllWindows()[0];
    return {
      plan: this.plan(),
      downloadReady: this.downloadedPath !== null,
      now: Date.now(),
      idleMs: Date.now() - this.lastInputAt,
      windowFocused: Boolean(window?.isFocused()),
      currentUrl: window?.webContents.getURL() ?? "",
      online: net.isOnline(),
      portable: isPortableBuild(),
      userRequested,
    };
  }

  /** Called on a timer and after every check. Says no far more often than yes. */
  async maybeInstall(userRequested = false): Promise<boolean> {
    if (this.installing) return false;
    if (!this.downloadedPath) {
      await this.maybeDownload();
      if (!this.downloadedPath) return false;
    }
    const decision = installWindow(this.context(userRequested));
    if (!decision.install) return false;
    return this.runInstaller();
  }

  /**
   * Quit-time install. The session is already over, so there is no match to
   * interrupt — this is the path that actually delivers "within 2 days" for a
   * team that closes the laptop at the end of the day.
   */
  installOnQuit(): boolean {
    if (this.installing || !this.downloadedPath) return false;
    if (!shouldInstallOnQuit({ plan: this.plan(), downloadReady: true, portable: isPortableBuild() })) {
      return false;
    }
    return this.spawnInstaller(this.downloadedPath, false);
  }

  private runInstaller(): boolean {
    const path = this.downloadedPath;
    if (!path) return false;
    this.installing = true;
    this.emit();
    const spawned = this.spawnInstaller(path, true);
    if (!spawned) {
      this.installing = false;
      this.emit();
      return false;
    }
    // Give the detached installer a moment to take its own lock before the
    // running app releases the files it is about to replace.
    setTimeout(() => app.quit(), 1_500);
    return true;
  }

  /**
   * NSIS silent install, detached so it survives this process exiting. It
   * relaunches Vantage itself (`--force-run` is electron-builder's NSIS flag
   * for exactly that), which is the "close the old version and run the new
   * one" half of the requirement.
   */
  private spawnInstaller(path: string, relaunch: boolean): boolean {
    try {
      const args = relaunch ? ["/S", "--force-run"] : ["/S"];
      const child = spawn(path, args, { detached: true, stdio: "ignore", windowsHide: true });
      child.unref();
      return true;
    } catch (error) {
      this.lastError = error instanceof Error ? error.message : String(error);
      return false;
    }
  }

  /**
   * May the shell replace what is on screen right now?
   *
   * Even a `required` update — one where the web app has declared this shell
   * unsupported — must not swap a scout's match form for an update notice
   * mid-match. When this says no, the takeover waits: the state event still
   * fires, and the gate applies at the next navigation or the next launch.
   */
  canInterruptNow(): boolean {
    const window = BrowserWindow.getAllWindows()[0];
    if (!window || window.isDestroyed()) return false;
    const url = window.webContents.getURL();
    if (!isLiveOpsUrl(url)) return true;
    return !window.isFocused();
  }

  /** Portable builds and any failed install still get a way forward. */
  async openDownloadPage(): Promise<void> {
    const url = this.manifest?.url ?? `https://github.com/${REPO}/releases/latest`;
    await shell.openExternal(url).catch(() => undefined);
  }

  /** "Not now" from the update page: push this version out by a day. */
  async defer(hours = 24): Promise<void> {
    if (!this.manifest) return;
    this.state = {
      ...this.state,
      deferredVersion: this.manifest.version,
      deferredUntil: Date.now() + hours * 60 * 60 * 1000,
    };
    await this.writeState();
    this.emit();
  }

  // -------------------------------------------------------------------------
  // Stale web page
  // -------------------------------------------------------------------------

  /**
   * Called from did-fail-load. One hard reload heals a page whose build was
   * deployed away under it — but a server that is actually down would turn that
   * into a reload loop, so it is allowed once per HEAL_COOLDOWN_MS and the
   * caller falls back to the offline screen when this returns false.
   */
  noteBrokenPage(): boolean {
    const now = Date.now();
    if (now - this.lastHealAt < HEAL_COOLDOWN_MS) return false;
    const window = BrowserWindow.getAllWindows()[0];
    if (!window || window.isDestroyed()) return false;
    if (!net.isOnline()) return false;
    this.lastHealAt = now;
    this.staleAssetSeen = false;
    window.webContents.reloadIgnoringCache();
    return true;
  }

  maybeReloadWeb(pageBroken = false) {
    const window = BrowserWindow.getAllWindows()[0];
    if (!window || window.isDestroyed()) return;
    const currentUrl = window.webContents.getURL();
    const reload = shouldReloadWeb({
      staleAssetSeen: this.staleAssetSeen,
      idleMs: Date.now() - this.lastInputAt,
      windowFocused: window.isFocused(),
      currentUrl,
      online: net.isOnline(),
      pageBroken,
    });
    if (!reload) return;
    // A page that no longer renders is reloaded straight away. Otherwise a new deploy is
    // offered with its release notes ("Vantage has been updated"), not swapped in silently.
    if (!pageBroken) {
      void this.checkWebRelease().then((asked) => {
        // Asked, put off, or the dialog is open right now: never swap the page under it.
        if (asked || this.webReleaseDismissed || this.webReleasePromptOpen) return;
        this.staleAssetSeen = false;
        window.webContents.reloadIgnoringCache();
      });
      return;
    }
    this.staleAssetSeen = false;
    window.webContents.reloadIgnoringCache();
  }

  // -------------------------------------------------------------------------
  // State file
  // -------------------------------------------------------------------------

  private stateFile(): string {
    return join(app.getPath("userData"), STATE_FILE);
  }

  private async readState(): Promise<UpdateState> {
    try {
      const raw = JSON.parse(await fs.readFile(this.stateFile(), "utf8")) as Record<string, unknown>;
      const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : undefined);
      return {
        version: typeof raw.version === "string" ? raw.version : undefined,
        firstSeenAt: num(raw.firstSeenAt),
        deferredVersion: typeof raw.deferredVersion === "string" ? raw.deferredVersion : undefined,
        deferredUntil: num(raw.deferredUntil),
      };
    } catch {
      return {};
    }
  }

  private async writeState(): Promise<void> {
    try {
      await fs.writeFile(this.stateFile(), JSON.stringify(this.state), "utf8");
    } catch {
      // A read-only profile must not break the shell.
    }
  }
}
