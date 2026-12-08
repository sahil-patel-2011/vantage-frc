import { describe, expect, it } from "vitest";
import { isTypingTarget, placeIndexForKey, placeShortcutLabel, placeShortcutsAllowedOn } from "./place-shortcuts";

describe("place shortcuts", () => {
  it("map G's number to the place in that position, within the places shown", () => {
    expect(placeIndexForKey("1", 5)).toBe(0);
    expect(placeIndexForKey("5", 5)).toBe(4);
    expect(placeIndexForKey("5", 4)).toBeNull();
    expect(placeIndexForKey("0", 5)).toBeNull();
    expect(placeIndexForKey("g", 5)).toBeNull();
    expect(placeIndexForKey("12", 5)).toBeNull();
  });

  it("label each place the way it is typed", () => {
    expect(placeShortcutLabel(0)).toBe("G 1");
    expect(placeShortcutLabel(4)).toBe("G 5");
  });

  it("leave keys to fields and editors", () => {
    expect(isTypingTarget({ tagName: "input" })).toBe(true);
    expect(isTypingTarget({ tagName: "TEXTAREA" })).toBe(true);
    expect(isTypingTarget({ tagName: "SELECT" })).toBe(true);
    expect(isTypingTarget({ tagName: "DIV", isContentEditable: true })).toBe(true);
    expect(isTypingTarget({ tagName: "SPAN", closest: () => ({}) })).toBe(true);
    expect(isTypingTarget({ tagName: "BUTTON", closest: () => null })).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });

  it("stay off on screens that read the keyboard themselves", () => {
    expect(placeShortcutsAllowedOn("/dashboard")).toBe(true);
    expect(placeShortcutsAllowedOn("/hours")).toBe(true);
    expect(placeShortcutsAllowedOn("/hours/kiosk")).toBe(false);
    expect(placeShortcutsAllowedOn("/hours/kiosk/setup")).toBe(false);
    expect(placeShortcutsAllowedOn("/display/stage")).toBe(false);
    expect(placeShortcutsAllowedOn("/displays")).toBe(true);
  });
});
