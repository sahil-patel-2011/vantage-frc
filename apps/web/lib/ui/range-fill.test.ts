import { describe, expect, it } from "vitest";
import { rangeFill } from "./range-fill";

const fill = (value: number, min: number, max: number) => (rangeFill(value, min, max) as Record<string, string>)["--range-fill"];

describe("rangeFill", () => {
  it("draws the track full up to the value", () => {
    expect(fill(0, 0, 2)).toBe("0%");
    expect(fill(1, 0, 2)).toBe("50%");
    expect(fill(20, 2, 20)).toBe("100%");
    expect(fill(5, 2, 20)).toBe("16.7%");
  });

  it("stays inside the track for odd input", () => {
    expect(fill(-3, 0, 10)).toBe("0%");
    expect(fill(30, 0, 10)).toBe("100%");
    expect(fill(Number.NaN, 0, 10)).toBe("0%");
    expect(fill(4, 4, 4)).toBe("0%");
  });
});
