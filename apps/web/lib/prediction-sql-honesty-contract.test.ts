import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const web = (...parts: string[]) => readFileSync(join(__dirname, "..", ...parts), "utf8");

describe("Prediction SQL refuses DEMO rows", () => {
  it("filters model_version / caveats demo on accuracy and match-delta queries", () => {
    // The insight loaders moved beside the route so Ask AI skills read the same rows.
    expect(web("lib/ai-insights/load.ts")).toContain("!~* 'demo'");
    expect(web("lib/match-delta-watcher/compute-match-delta-watcher.ts")).toContain("!~* 'demo'");
    expect(web("lib/display/index.ts")).toContain("!~* 'demo'");
    expect(web("lib/dashboard/snapshot.ts")).toContain("isDemoPrediction");
  });
  it("uses the same org-scoped, pre-start official grading read before picking a model",()=>{
    const reader=web("lib/strategy/recorded-outcomes.ts");
    for (const predicate of ["p.org_id=$1::uuid","NOT m.placeholder","p.scored_at<m.actual_time","m.winning_alliance IN ('red','blue')","p.caveats::text","p.model_version","!~* 'demo'"]) expect(reader).toContain(predicate);
    expect(reader).toMatch(/p\.scored_at<m\.actual_time[\s\S]+ORDER BY p\.match_key[\s\S]+p\.scored_at DESC, p\.id DESC/);
    for(const caller of ["lib/ai-insights/load.ts","lib/match-delta-watcher/compute-match-delta-watcher.ts","app/api/strategy/evaluation/route.ts"]){
      expect(web(caller)).toContain("readRecordedOutcomes(client");expect(web(caller)).not.toContain("p.actual_winner");
    }
  });
});
