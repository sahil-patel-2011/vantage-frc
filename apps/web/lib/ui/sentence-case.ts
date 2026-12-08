/** A stored value shown as a label: "needs_review" → "Needs review", "high" → "High". */
export function sentenceCase(value: string): string {
  const words = value.replace(/[_-]+/g, " ").trim();
  return words ? words[0]!.toUpperCase() + words.slice(1) : words;
}
