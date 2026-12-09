import type { StorageLike } from "../sign-in/remembered-account";

// Only the opaque receipt goes through OAuth, email verification or recovery.
// Neither the join code nor the team number goes into a server-visible URL.
export const JOIN_PREFILL_KEY = "vantage.join.pending.v1";
const lifetime = 15 * 60_000;
type Prefill = { team: string; pin: string };
const valid = (team: unknown, pin: unknown): boolean =>
  typeof team === "string" && /^\d{1,5}$/.test(team) && Number(team) > 0 &&
  typeof pin === "string" && /^\d{6}$/.test(pin);

export function clearJoinPrefill(store?: Pick<StorageLike, "removeItem"> | null) {
  try { store?.removeItem(JOIN_PREFILL_KEY); } catch { /* Tab storage can be unavailable. */ }
}

export function joinPrefill(fragment: string, receipt: string | null, store: StorageLike | null,
  makeId: () => string, now = Date.now()): { answers: Prefill | null; receipt: string | null } {
  if (fragment) {
    clearJoinPrefill(store);
    const params = new URLSearchParams(fragment.replace(/^#/, ""));
    const team = params.get("team") ?? "", pin = params.get("code") ?? "";
    if (valid(team, pin)) {
      const answers = { team, pin };
      try {
        if (store) {
          const id = makeId();
          store.setItem(JOIN_PREFILL_KEY, JSON.stringify({ ...answers, id, until: now + lifetime }));
          return { answers, receipt: id };
        }
      } catch { /* Manual entry still works when storage is disabled. */ }
      return { answers, receipt: null };
    }
  } else if (receipt && /^[\da-f-]{36}$/i.test(receipt)) {
    try {
      const saved = JSON.parse(store?.getItem(JOIN_PREFILL_KEY) ?? "null");
      if (saved?.id === receipt && Number.isFinite(saved.until) && saved.until > now &&
          saved.until <= now + lifetime && valid(saved.team, saved.pin)) {
        return { answers: { team: saved.team, pin: saved.pin }, receipt };
      }
    } catch { /* Invalid or expired receipts never prefill the form. */ }
  }
  clearJoinPrefill(store);
  return { answers: null, receipt: null };
}
