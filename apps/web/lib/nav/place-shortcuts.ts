/**
 * Keyboard jumps between the five places: press G, then the place's number in the sidebar
 * (G 1 is Home). "/" opens search, as ⌘K does. These are bare keys, so they only count when the
 * person is not typing, no dialog is open, and the screen does not read the keyboard itself.
 */

/** How long after G the number still counts. */
export const PLACE_CHORD_MS = 1200;

/** Screens that read every keystroke (a card scanner types into the kiosk) or have no person at a keyboard. */
const KEYBOARD_OWNED_PREFIXES = ["/hours/kiosk", "/display"];

export function placeShortcutsAllowedOn(pathname: string): boolean {
  const path = pathname.split("?")[0] || "/";
  return !KEYBOARD_OWNED_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

type KeyTarget = { tagName?: string; isContentEditable?: boolean; closest?: (selector: string) => unknown } | null;

/** A field, an editor or a control that takes letters: the key is the person's, not ours. */
export function isTypingTarget(target: KeyTarget): boolean {
  if (!target) return false;
  const tag = (target.tagName ?? "").toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest?.('[contenteditable=""],[contenteditable="true"],[role="textbox"],[role="combobox"]'));
}

/** The place index (0-based) a key picks after G, or null when it is not one of the first `count`. */
export function placeIndexForKey(key: string, count: number): number | null {
  if (!/^[1-9]$/.test(key)) return null;
  const index = Number(key) - 1;
  return index < count ? index : null;
}

/** The hint beside a place: "G 1". */
export function placeShortcutLabel(index: number): string {
  return `G ${index + 1}`;
}
