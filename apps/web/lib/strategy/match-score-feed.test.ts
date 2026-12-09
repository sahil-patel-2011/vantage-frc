import { describe, expect, it } from "vitest";
import { writeFileSync } from "node:fs";
import { HOLDOUT_EVENT_KEYS, forecastMatch } from "../../../../packages/prediction-strategy/src/walk-forward";
import { load2026FixtureFile, type FixtureScore } from "../../../../packages/prediction-strategy/test/replay-fixtures";
import strengths from "../../../../packages/prediction-strategy/test/fixtures/season-strength.json";
import { scoreFromFeed, tvScore, type MatchScoreInputs } from "./match-score-feed";
import { forecastActiveMatch } from "./card-forecast";
import { updateSeasonPriors } from "./card-strength";
import { categorySamplesFromMatches } from "../opr/alliance-results";
import type { FeedbackGame } from "./feedback-calibration";

const teams = Array.from({ length: 6 }, (_, i) => `frc${i + 1}`);
const cold: MatchScoreInputs = { season: 2027, eventKey: "2027trial", matchKey: "2027trial_qm3", startDate: "2027-03-01", level: "qm",
  red: teams.slice(0,3), blue: teams.slice(3), played: [],
  priors: teams.map((team,i) => ({ team, event: "2027earlier", matches: 8, opr: 10+i })) };
describe("one score feed for the TV and Home", () => {
  it("counts a team's rating once per earlier same-game event, never the target or last year's points", () => {
    const r = cold.priors[0]!;
    const updated = updateSeasonPriors({...cold, priors:[r,r,{...r,event:cold.eventKey,opr:500},{...r,event:"2026past",opr:900},
      {...r,event:"2027second",matches:4,opr:40}]});
    expect(updated?.get(r.team)?.sameWeight).toBe(12);
    expect(updated?.get(r.team)?.samePoints).toBe(20);
  });
  it("can use real same-game ratings for a new season without inventing categories or intervals", () => {
    const score = scoreFromFeed(cold);
    expect(score).toMatchObject({ modelId:"same-game-total-opr", categoriesKnown:false, red:{auto:null,teleop:null}, errorBand:null });
    expect(score!.blue.total).toBeGreaterThan(score!.red.total);
    expect(tvScore({ ...cold, priors: [] })).toBeNull();
    expect(tvScore({ ...cold, red: ["frc1"] })).toBeNull();
  });
  it("does not count the target, a different event, duplicated reports or an incomplete scoreboard", () => {
    const row = { matchKey:"2027trial_qm1", matchNumber:1, redAlliance:{teamKeys:teams.slice(0,3),score:120}, blueAlliance:{teamKeys:teams.slice(3),score:20}, scoreBreakdown:null };
    const score = tvScore({...cold, played:[row,row,{...row,matchKey:cold.matchKey},{...row,matchKey:"2026other_qm1"},
      {...row,matchKey:"2027trial_qm2",blueAlliance:{teamKeys:teams.slice(3),score:-1}}]});
    expect(score?.observedMatches).toBe(1);
    expect(score!.red).toBeGreaterThan(tvScore(cold)!.red);
  });
  it("replays the deployed calculation on the held-out events, scoring only common predictions", () => {
    const file = load2026FixtureFile();
    let matched = 0, withPriors = 0, count = 0, baseAbs = 0, liveAbs = 0, nWin = 0, baseBrier = 0, liveBrier = 0;
    let archivedCount = 0, archiveAbs = 0, comparableAbs = 0;
    let unchangedBrier=0,adaptiveBrier=0,shadowBrier=0,graded=0,adjusted=0;
    for (const event of file.events.filter(e => (HOLDOUT_EVENT_KEYS as readonly string[]).includes(e.key))) {
      const before = new Set(strengths.events.filter(e => e.year === 2026 && e.end < event.start && e.key !== event.key).map(e => e.key));
      const prior = strengths.ratings.filter(r => before.has(r.event));
      const played: MatchScoreInputs["played"] = [];
      const feedback:FeedbackGame[]=[];
      for (const m of file.matches.filter(row => row.event === event.key).sort((a,b) => a.order-b.order)) {
        const red = m.red.map(n => `frc${n}`), blue = m.blue.map(n => `frc${n}`);
        const lineup = new Set([...red,...blue]);
        const feed = {eventKey:event.key,season:2026,startDate:event.start,matchKey:m.key,level:m.level,red,blue,played,priors:prior.filter(r=>lineup.has(r.team))};
        const base = forecastMatch({season:2026,red,blue,level:m.level,played:categorySamplesFromMatches(played)});
        const a = "skipReason" in base ? null : base, b = scoreFromFeed(feed);
        const adaptive=scoreFromFeed({...feed,feedback});
        if(b && adaptive) {
          if(m.redScore.total!==m.blueScore.total){
            const y=Number(m.redScore.total>m.blueScore.total);
            const shadow="calibration" in adaptive ? adaptive.calibration.candidate.pRed : adaptive.redWinProbability;
            unchangedBrier+=(b.redWinProbability-y)**2;adaptiveBrier+=(adaptive.redWinProbability-y)**2;shadowBrier+=(shadow-y)**2;graded++;
            if(b.redWinProbability!==shadow)adjusted++;
          }
          feedback.push({model:`${b.modelId}@1`,red:b.red.total,blue:b.blue.total,pRed:b.redWinProbability,
            actualRed:m.redScore.total,actualBlue:m.blueScore.total,winner:m.winner});
        }
        const archive = forecastActiveMatch({...feed, played:categorySamplesFromMatches(played)});
        if (b && !("skipReason" in archive)) {
          archivedCount++;
          archiveAbs += Math.abs(archive.red.total-m.redScore.total)+Math.abs(archive.blue.total-m.blueScore.total);
          comparableAbs += Math.abs(b.red.total-m.redScore.total)+Math.abs(b.blue.total-m.blueScore.total);
        }
        count++; if (b) withPriors++;
        if (a && b) {
          matched++;
          baseAbs += Math.abs(a.red.total-m.redScore.total)+Math.abs(a.blue.total-m.blueScore.total);
          liveAbs += Math.abs(b.red.total-m.redScore.total)+Math.abs(b.blue.total-m.blueScore.total);
          if (m.redScore.total !== m.blueScore.total) {
            const won = Number(m.redScore.total > m.blueScore.total); nWin++;
            baseBrier += (a.redWinProbability-won)**2; liveBrier += (b.redWinProbability-won)**2;
          }
        }
        const split = (s: FixtureScore) => ({autoPoints:s.auto,teleopFuelPoints:s.teleop,endGameTowerPoints:s.endgame,foulPoints:s.foul});
        played.push({matchKey:m.key,matchNumber:m.order,redAlliance:{teamKeys:red,score:m.redScore.total},blueAlliance:{teamKeys:blue,score:m.blueScore.total},
          scoreBreakdown:{red:split(m.redScore),blue:split(m.blueScore)}});
      }
    }
    const metrics = { count, withPriors, matched, eventOnlyMAE:baseAbs/(2*matched), sameSeasonMAE:liveAbs/(2*matched),
      eventOnlyBrier:baseBrier/nWin, sameSeasonBrier:liveBrier/nWin,
      archivedCount, archiveMAE:archiveAbs/(2*archivedCount), comparableMAE:comparableAbs/(2*archivedCount),
      graded,adjusted,uncorrectedBrier:unchangedBrier/graded,adaptiveBrier:adaptiveBrier/graded,shadowBrier:shadowBrier/graded };
    console.info("Listed-order 2026 replay (not a live publication-time trial):", metrics);
    if (process.env.VANTAGE_SCORE_REPLAY_REPORT) writeFileSync(process.env.VANTAGE_SCORE_REPLAY_REPORT, JSON.stringify(metrics,null,2));
    expect(matched).toBeGreaterThan(500);
    expect(withPriors).toBeGreaterThanOrEqual(matched);
    expect(Number.isFinite(metrics.sameSeasonBrier)).toBe(true);
    expect(metrics.comparableMAE).toBeLessThanOrEqual(metrics.archiveMAE + .01);
    expect(metrics.adaptiveBrier).toBe(metrics.uncorrectedBrier);
  },60_000);
});
