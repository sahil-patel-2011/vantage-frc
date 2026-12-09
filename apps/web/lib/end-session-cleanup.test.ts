import { afterEach, expect, it, vi } from "vitest";
import { clearEndedSessionData } from "./sign-out";
import { composerStore } from "./chat/composer-draft";
import { PENDING_INVITE_STORAGE_KEY } from "./invite/invite-flow";
import { JOIN_PREFILL_KEY } from "./team/join-prefill";
const clear = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("./offline/feature-cache", () => ({ clearFeatureSnapshotsOnSignOut: clear }));
vi.mock("./offline/identity", () => ({ forgetOfflineIdentity: vi.fn() }));
function storage(): Storage {
  const rows = new Map<string, string>();
  return {
    get length() {
      return rows.size;
    },
    key: (i) => [...rows.keys()][i] ?? null,
    getItem: (k) => rows.get(k) ?? null,
    setItem: (k, v) => void rows.set(k, v),
    removeItem: (k) => void rows.delete(k),
    clear: () => rows.clear(),
  };
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
it("preserves drafts on sign-out, then removes only the deleted account's drafts even if shell-cache cleanup fails", async () => {
  const local = storage(),
    tab = storage();
  vi.stubGlobal("window", { localStorage: local, sessionStorage: tab });
  const a = composerStore("a", "team", local),
    b = composerStore("b", "team", local);
  a.save("private", "first");
  b.save("private", "other");
  tab.setItem(PENDING_INVITE_STORAGE_KEY, "fixture");
  tab.setItem(JOIN_PREFILL_KEY, "fixture");
  const del = vi.fn(async () => true);
  vi.stubGlobal("caches", { keys: async () => ["vantage-shell-1", "unrelated"], delete: del });
  expect(await clearEndedSessionData()).toBe(true);
  expect(del.mock.calls).toEqual([["vantage-shell-1"]]);
  expect(tab.getItem(PENDING_INVITE_STORAGE_KEY)).toBeNull();
  expect(tab.getItem(JOIN_PREFILL_KEY)).toBeNull();
  expect(a.read("private")).toBe("first");
  del.mockRejectedValueOnce(new Error("storage failure"));
  expect(await clearEndedSessionData("a")).toBe(false);
  expect(clear).toHaveBeenCalledTimes(2);
  expect(a.read("private")).toBeNull();
  expect(b.read("private")).toBe("other");
});
