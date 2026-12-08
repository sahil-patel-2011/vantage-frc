import { describe, expect, it } from "vitest";
import { sentenceCase } from "./sentence-case";

describe("sentenceCase", () => {
  it("capitalises the first word only and spells out separators", () => {
    expect(sentenceCase("high")).toBe("High");
    expect(sentenceCase("needs_review")).toBe("Needs review");
    expect(sentenceCase("run-failed")).toBe("Run failed");
    expect(sentenceCase("Already fine")).toBe("Already fine");
    expect(sentenceCase("")).toBe("");
  });
});
