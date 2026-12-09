import { expect, it } from "vitest";
import type { DisplaySnapshot } from "./index";
import { projectWallSnapshot } from "./wall-queue";

const nextMatch = {matchKey:"2027test_qm2",matchNumber:2,compLevel:"qm",scheduledTime:null,
  redAlliance:{teamKeys:["frc1"]},blueAlliance:{teamKeys:["frc2"]}};
const snapshot: DisplaySnapshot = {board:{name:"Pit",preset:"custom",widgets:[]},organization:{name:"Practice",teamNumber:1},
  activeEvent:{eventKey:"2027test",name:null},nextMatch,prediction:null,eventStatus:null,readiness:null,
  scouting:{assignments:0,reports:0,openDisagreements:0},strategyHeadline:null,updatedAt:"2026-12-09T15:00:00Z"};
it("projects only this team's queue call for the displayed match, without exposing other Nexus data", () => {
  const queueSource = { syncedAt:snapshot.updatedAt,live:{announcements:["not part of this tile"],matches:[
    {label:"Qualification 1",redTeams:["1"],status:"On field"},
    {matchKey:nextMatch.matchKey,redTeams:["3"],status:"On deck"},
    {label:"Qualification 2",redTeams:["1"],status:"Now queuing",times:{estimatedQueueTime:50_000}},
  ]}};
  const result = projectWallSnapshot({...snapshot,queueSource});
  expect(result).not.toHaveProperty("queueSource");
  expect(result.queue?.ourMatches).toHaveLength(1);
  expect(result.queue?.ourMatches[0]).toMatchObject({label:"Qualification 2",estimatedQueueTime:50_000});
  expect(result.queue?.announcements).toEqual([]);
  expect(projectWallSnapshot({...snapshot,nextMatch:null,queueSource}).queue).toBeUndefined();
});
