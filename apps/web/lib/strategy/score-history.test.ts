import { expect,it } from "vitest";
import type { MatchForecast } from "@vantage/prediction-strategy";
import { scoreCall } from "./score-history";
import type { MatchScoreInputs } from "./match-score-feed";

it("freezes issued intervals without manufacturing a bound for an unranged or AI-adjusted score",()=>{
  const feed:MatchScoreInputs={matchKey:"2027test_qm1",eventKey:"2027test",season:2027,startDate:null,level:"qm",
    red:["frc1","frc2","frc3"],blue:["frc4","frc5","frc6"],played:[],priors:[]};
  const side={total:10,auto:null,teleop:null,endgame:null,foul:null};
  const base:MatchForecast={modelId:"fixture",red:side,blue:side,redWinProbability:.5,categoriesKnown:false,
    errorBand:null,redBand:null,blueBand:null,redLow:0,redHigh:20,blueLow:null,blueHigh:30,confidence:"Test only"};
  const original=scoreCall(feed,base);
  expect(original.evidence.intervals).toEqual({red:[0,20],blue:null});
  expect(scoreCall(feed,{...base,redHigh:22}).signature).not.toBe(original.signature);
  expect(scoreCall(feed,base,{forecast:{...base,red:{...side,total:12}},note:"Team adjustment"}).evidence.intervals).toBeNull();
});
