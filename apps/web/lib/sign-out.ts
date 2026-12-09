import { safeAppPath } from "./security/safe-navigation";
import { forgetOfflineIdentity } from "./offline/identity";
import { clearFeatureSnapshotsOnSignOut } from "./offline/feature-cache";
import { PENDING_INVITE_STORAGE_KEY } from "./invite/invite-flow";
import { ONBOARDING_ANSWERS_PREFIX } from "./onboarding/entry-journey";
import { clearPendingCode, tabStorage } from "./sign-in/pending-code";
import { browserStorage, clearRememberedAccount } from "./sign-in/remembered-account";
import { forgetAccountMemory } from "./nav/shell-memory";
import { forgetDeletedAccountDrafts } from "./chat/composer-draft";
import { clearJoinPrefill } from "./team/join-prefill";

/**
 * What the way in left on this device about the person: the address sign-in remembered, a code
 * step kept for a reload, and onboarding answers not yet saved. Teams share shop laptops and
 * school Chromebooks; the next person signing in saw the last one's full school address
 * prefilled, often with their name in it (QA A1-09).
 */
export function forgetEntryTraces(): void {
  clearRememberedAccount(browserStorage());
  clearPendingCode(tabStorage());
  clearJoinPrefill(tabStorage());
  // The avatar letter and team role the shell showed while loading.
  forgetAccountMemory(browserStorage() as Pick<Storage, "removeItem"> | null);
  for (const store of [browserStorage(), tabStorage()]) {
    try {
      if (!store || !("length" in store)) continue;
      const storage = store as Storage;
      const keys: string[] = [];
      for (let index = 0; index < storage.length; index += 1) {
        const key = storage.key(index);
        if (key?.startsWith(ONBOARDING_ANSWERS_PREFIX) || key?.startsWith("vantage.appsScriptSecret.")) keys.push(key);
      }
      for (const key of keys) storage.removeItem(key);
    } catch {
      // Storage blocked: nothing was kept there either.
    }
  }
}

/** Let an Electron renderer clear device state before its session cookie changes the window. */
export async function desktopCleanupWindow(begin:boolean) {
  try {await (window as Window & {vantageDesktop?:{sessionCleanup?:(begin:boolean)=>Promise<void>}}).vantageDesktop?.sessionCleanup?.(begin);} catch { /* Older shells navigate from the cookie event. */ }
}
/** Server session already ended. Do not send another sign-out (especially after account deletion). */
export async function clearEndedSessionData(deletedUserId?:string):Promise<boolean> {
  forgetOfflineIdentity();
  try { window.sessionStorage.removeItem(PENDING_INVITE_STORAGE_KEY); } catch { /* Storage can be disabled. */ }
  forgetEntryTraces();
  const cleanup = await Promise.allSettled([
    clearFeatureSnapshotsOnSignOut(),
    (async()=>{
      if (typeof caches !== "undefined") await Promise.all((await caches.keys()).filter(key=>key.startsWith("vantage-shell-")).map(key=>caches.delete(key)));
    })(),
    (async()=>{if(deletedUserId)forgetDeletedAccountDrafts(deletedUserId,window.localStorage);})(),
  ]);
  return cleanup.every(result=>result.status==="fulfilled");
}

/** Better Auth client sign-out — clears session cookies then hard-navigates away. */
export async function signOutAndRedirect(redirectTo = "/") {
  await desktopCleanupWindow(true);
  try {
    const response = await fetch("/api/auth/sign-out", {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) throw new Error("Sign-out failed");
  } catch {
    await desktopCleanupWindow(false);
    window.alert("Could not sign out. Check your connection and try again.");
    return false;
  }
  if (!await clearEndedSessionData()) {
    window.alert("You are signed out, but downloaded views could not be cleared. Clear this site's browser storage before sharing this device.");
  }
  await desktopCleanupWindow(false);
  window.location.assign(safeAppPath(redirectTo, "/"));
  return true;
}
