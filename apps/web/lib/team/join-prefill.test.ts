import { expect, it } from "vitest";
import { JOIN_PREFILL_KEY, joinPrefill } from "./join-prefill";

const receipt = "c28ff346-0aab-46fc-884e-e74126b57041";
const fragment = "#team=254&code=001752";
const now = 1000000;
const tab = () => {
  const rows = new Map<string,string>();
  return { setItem: (k: string, v: string) => { rows.set(k,v); }, getItem: (k: string) => rows.get(k) ?? null, removeItem: (k: string) => { rows.delete(k); } };
};
it("keeps leading zeroes for the same tab and receipt, not for fresh visits or another tab", () => {
  const store = tab();
  const saved = joinPrefill(fragment, null, store, () => receipt, now);
  expect(saved).toEqual({ answers: { team: "254", pin: "001752" }, receipt });
  expect(joinPrefill("", receipt, store, () => "", now + 100)).toEqual(saved);
  expect(joinPrefill("", receipt, tab(), () => "", now + 100).answers).toBeNull();
  expect(joinPrefill("", null, store, () => "", now + 100).answers).toBeNull();
  expect(store.getItem(JOIN_PREFILL_KEY)).toBeNull();
});
it.each(["expired", "future", "different", "corrupt", "bad-link"])("discards a %s handoff without showing another code", reason => {
  const store = tab(); joinPrefill(fragment, null, store, () => receipt, now);
  if (reason === "corrupt") store.setItem(JOIN_PREFILL_KEY, "{oops");
  expect(joinPrefill(reason === "bad-link" ? "#team=254&code=1234567" : "", reason === "different" ? receipt.replace("c","d") : receipt,
    store, () => "", now + (reason === "expired" ? 16*60000 : reason === "future" ? -1000 : 1)).answers).toBeNull();
  expect(store.getItem(JOIN_PREFILL_KEY)).toBeNull();
});
it("still fills in the current page if private browsing blocks storage", () => {
  expect(joinPrefill(fragment, null, null, () => receipt, now)).toEqual({ answers: { team: "254", pin: "001752" }, receipt: null });
});
