// Only used by the local capture harness and browser tests. No team credentials,
// network datasets or private account data are inputs to the public pictures.
import type { Page } from "@playwright/test";
import archive from "../../packages/prediction-strategy/test/fixtures/2026-played-matches.json";
import { scoreFromFeed } from "../../apps/web/lib/strategy/match-score-feed";

export const tourOrg = "e5000000-0000-4000-8000-000000000001";
const userId = "e5000000-0000-4000-8000-000000000002";
const eventKey = "2026gagr";
const eventName = "GRITS 2026";
const match = archive.matches.find(m => m.key === `${eventKey}_qm32`)!;
const earlier = archive.matches.filter(m => m.event === eventKey && m.order < match.order);
const ourTeam = match.red[0]!;
const previous = earlier.filter(m => [...m.red, ...m.blue].includes(ourTeam)).at(-1)!;
const onRed = previous.red.includes(ourTeam);
const us = (onRed ? previous.redScore : previous.blueScore).total;
const opp = (onRed ? previous.blueScore : previous.redScore).total;
const keys = (ns: number[]) => ns.map(n => `frc${n}`);
const split = (s: typeof match.redScore) => ({autoPoints:s.auto,teleopFuelPoints:s.teleop,endGameTowerPoints:s.endgame,foulPoints:s.foul});
const forecast = scoreFromFeed({season:2026,eventKey,matchKey:match.key,level:match.level,startDate:"2026-10-16",priors:[],
  red:keys(match.red), blue:keys(match.blue), played:earlier.map(m=>({matchKey:m.key,matchNumber:m.number,
    redAlliance:{teamKeys:keys(m.red),score:m.redScore.total},blueAlliance:{teamKeys:keys(m.blue),score:m.blueScore.total},
    scoreBreakdown:{red:split(m.redScore),blue:split(m.blueScore)}}))});
if (!forecast) throw new Error("The archived match must have enough earlier evidence for the preview.");

const taskTitles = ["Check bumper mounts", "Pack the driver station", "Review the pit checklist"];
const events = [
  ["Drive-team briefing", "2026-10-17T13:00:00Z"], ["Pit handoff", "2026-10-17T14:30:00Z"], ["Scouting debrief", "2026-10-17T19:00:00Z"],
].map(([title, startsAt], i) => ({id:`meeting-${i}`,title,startsAt,endsAt:null,kind:"meeting",location:"Team pit",notes:"",
  subteamId:null,subteamName:null,subteamColor:null,createdByName:null,myRsvp:null,rsvpGoing:0,rsvpMaybe:0,rsvpNo:0}));
const tasks = taskTitles.map((title,i)=>({id:`task-${i}`, title, status:i===0?"doing":"todo", assigneeName:null}));
const live = (type:string,data:Record<string,unknown>) => ({status:"live",type,data});
const widgets = {
  team_todos:live("team_todos",{items:tasks,open:tasks.length,mine:0}),
  calendar_today:live("calendar_today",{items:events}),
  recent_result:live("recent_result",{matchKey:previous.key,result:us === opp ? "T" : us > opp ? "W" : "L",us,opp}),
  next_match:live("next_match",{matchKey:match.key,matchNumber:match.number,compLevel:"qm",ourAlliance:"red",
    partners:match.red.slice(1).map(String),opponents:match.blue.map(String), modelVersion:forecast.modelId,
    pRed:forecast.redWinProbability,pBlue:1-forecast.redWinProbability,redPredicted:Math.round(forecast.red.total),
    bluePredicted:Math.round(forecast.blue.total),href:`/competition?tab=strategy&matchKey=${match.key}&orgId=${tourOrg}`}),
  cad_resources:live("cad_resources",{items:[{title:"FRCDesign part library"},{title:"Practice assembly"}]}),
};
const card = (type:string,x:number,y:number,w:number,h:number)=>({i:type,type,x,y,w,h});
const boards = [
  {id:"e5000000-0000-4000-8000-000000000003",scope:"personal",name:"Field crew",layout:[
    card("next_match",0,0,7,4),card("team_todos",7,0,5,4),card("recent_result",0,4,6,3),card("calendar_today",6,4,6,3)]},
  {id:"e5000000-0000-4000-8000-000000000004",scope:"personal",name:"Shop night",layout:[
    card("team_todos",0,0,6,4),card("calendar_today",6,0,6,4),card("cad_resources",0,4,5,3),card("next_match",5,4,7,3)]},
];
const me = {authenticated:true,userId,orgId:tourOrg,name:"Alex",firstName:"Alex",orgName:"Practice workspace",
  role:"owner",memberships:[{orgId:tourOrg,role:"owner",orgName:"Practice workspace"}],hubAccess:null,sponsorsAllowed:true};
const schema = {id:"e5000000-0000-4000-8000-000000000005",orgId:tourOrg,type:"match",year:2026,version:1,
  definition:{title:"Match observations",fields:[{key:"observations",label:"Match notes",type:"text"}]}};
// The Blue Alliance's GRITS Alliances table: in pick order for alliances 1
// and 2, not a fictional ranking of teams or their private scouting notes.
const selection = [[1771,"first","5–3–0"],[4188,"first","5–3–0"],[4509,"second","2–6–0"],[6925,"second","2–6–0"],[1261,"watch","8–0–0"],[2974,"watch","8–0–0"]] as const;
const picks = selection.map(([n,tier],i)=>({teamKey:`frc${n}`,teamNumber:n,nickname:null,rank:i+1,tier,notes:null}));

export async function tourWorkspace(page: Page, origin: string, options: {taskWidget?: () => Record<string, unknown>} = {}) {
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) throw new Error("Use a dedicated local preview.");
  let board = boards[0]!;
  await page.context().addCookies([{name:"vantage-e2e-session",value:"authenticated",httpOnly:true,url:origin}]);
  await page.addInitScript(()=>{localStorage.setItem("vantage.tour.v1","done");localStorage.setItem("vantage-theme-pref","light");});
  await page.clock.setFixedTime(new Date("2026-10-17T12:15:00Z"));
  await page.route("**/*",route=>{
    const url=new URL(route.request().url()), json=(body:unknown)=>route.fulfill({json:body});
    if(url.origin!==origin) return route.abort();
    if(!url.pathname.startsWith("/api/")) return route.continue();
    switch(url.pathname) {
      case "/api/me": return json(me);
      case "/api/theme": return json({theme:"light",persisted:true});
      case "/api/branding": return json({org:null,appearance:{}});
      case "/api/auth/get-session": return json({user:{id:userId,name:"Alex"}});
      case "/api/role-onboarding": return json({status:"live",orgId:tourOrg,tracks:[],totalCount:0,doneCount:0});
      case "/api/dashboards": {
        if(route.request().method()==="POST"){
          const body=route.request().postDataJSON();
          if(body.action!=="activate") return route.fulfill({status:405});
          board=boards.find(b=>b.id===body.id) ?? board; return json(board);
        }
        const currentWidgets = options.taskWidget ? {...widgets, team_todos: live("team_todos", options.taskWidget())} : widgets;
        return json({role:"owner",boards,active:board,widgets:currentWidgets,context:{eventName,tbaConfigured:true,hasScoutingSchemas:true}});
      }
      case "/api/scouting/bootstrap": return json({eventKey,eventName,schemas:[schema],assignments:[],recentEntries:[],scouted:[],
        scoutIdentity:{userId,displayName:"Alex"},matches:[{matchKey:match.key,compLevel:"qm",matchNumber:match.number,
          redAlliance:{teamKeys:keys(match.red)},blueAlliance:{teamKeys:keys(match.blue)}}]});
      case "/api/scouting/stations": return json({orgId:tourOrg,eventKey,scouted:[],active:[{matchKey:match.key,teamKey:`frc${match.red[1]}`,remainingMs:60_000}]});
      case "/api/strategy/pick-desk": return json({orgId:tourOrg,eventKey,eventName,canEdit:true,
        candidates:selection.map(([n,,record])=>({teamKey:`frc${n}`,teamNumber:n,record:`Quals ${record}`})),pickMode:"low_data_tba",scoutedTeams:0,
        pickLists:[{id:"e5000000-0000-4000-8000-000000000006",eventKey,name:"GRITS finals study",revision:1,status:"open",entries:picks}],
        epaDrifts:[],strategySeats:[],sources:[]});
      case "/api/team/calendar": return json({status:"ready",context:{...me,canManage:true},events,
        subteams:[],members:[],duties:[],travelLegs:[],mySubteamIds:[],attendanceEvents:[],practiceSessions:[],
        calendarFeed:{token:null,scope:"personal",subteamId:null}});
      default: return json({});
    }
  });
}

export const tourPaths = {
  home:`/dashboard?orgId=${tourOrg}`,
  scout:`/scout/match?orgId=${tourOrg}&eventKey=${eventKey}`,
  build:`/cad/setup?orgId=${tourOrg}#frcdesign`,
  plan:`/team?tab=calendar&orgId=${tourOrg}`,
  picks:`/competition?tab=picks&orgId=${tourOrg}`,
};
