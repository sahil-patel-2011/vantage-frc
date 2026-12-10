import type { Page } from "@playwright/test";
import { computeMetrics, sortTodos, withFlags, type TeamTodo } from "../../apps/web/lib/todos";
import { tourOrg, tourWorkspace } from "../marketing/tour-workspace";

const userId = "e5000000-0000-4000-8000-000000000002";
const asOf = "2026-10-17";
export const handoff = "Pack the spare wrist encoder";
const jobs = [
  ["Check bumper mounts", "Check the front latches and the rear pins before the cart leaves the pit."],
  ["Test the gripper release", "Run one slow cycle and check that the game piece clears the fingers."],
  ["Pack the driver station", "Laptop, wired controllers and the spare ethernet cable go together."],
  ["Label the charged batteries", "Put the freshly checked batteries on the ready shelf."],
  ["Inspect the elevator cable", "Look at the drum and both hard stops with the mechanism disabled."],
  ["Restock the fastener drawer", "Bring the common sizes back to the marked bin levels."],
  ["Charge the scouting phones", "Leave one spare cable with the lead scout."],
  ["Check the pit cart", "Make sure the battery strap and wheel locks are in the kit."],
  ["Review the match checklist", "Walk through the short list before the drive-team briefing."],
  ["Return the inspection tools", "Keep the scale and frame-perimeter tools in the same case."],
] as const;

/** Stateful transport for the isolated film only. Every row below is a practice
 * example. The web app still renders, scrolls and submits its normal task forms. */
export async function filmWorkspace(page: Page, origin: string) {
  const rows: TeamTodo[] = [];
  function add(title:string, notes:string, createdAt:string, index:number) {
    rows.push(withFlags({
      id:`f5000000-0000-4000-8000-${String(index+1).padStart(12,"0")}`,
      title,notes,status:index===0?"doing":"todo", assigneeUserId:null,assigneeName:null,
      subteamId:null,subteamName:null,subteamColor:null,dueOn:null,completedAt:null,completedBy:null,
      createdBy:userId,createdByName:"Practice member",createdAt,updatedAt:createdAt,
    },asOf));
  }
  jobs.forEach(([title,note],i)=>add(title,note,new Date(Date.UTC(2026,9,16,12,0,-i)).toISOString(),i));
  const view = () => ({status:"live",orgId:tourOrg,teamNumber:1414,currentUserId:userId,
    members:[{userId,name:"Practice member",role:"owner"}],subteams:[],todos:sortTodos(rows),
    metrics:computeMetrics(rows,userId),focusTodoId:null,computedAt:asOf+"T12:15:00Z"});
  await tourWorkspace(page,origin,{taskWidget:()=>({
    items:sortTodos(rows).filter(r=>r.status!=="done").slice(0,5), open:rows.filter(r=>r.status!=="done").length,mine:0,
  })});
  const writes:string[]=[];
  await page.route(/\/api\/todos(?:\?|$)/, async r=>{
    if(new URL(r.request().url()).origin!==origin) return r.abort();
    if(r.request().method()==="POST"){
      const b=r.request().postDataJSON();
      if(b.orgId!==tourOrg) return r.fulfill({status:403,json:{error:"Wrong practice workspace"}});
      if(b.action==="create-todo" && b.title===handoff && !rows.some(row=>row.title===handoff)){
        add(b.title,b.notes??"",asOf+"T12:15:00Z",rows.length);writes.push("created");
      }else if(b.action==="update-todo" && b.status==="done"){
        const row=rows.find(item=>item.id===b.todoId && item.title===handoff);
        if(!row) return r.fulfill({status:404,json:{error:"Unknown practice task"}});
        row.status="done";row.completedAt=asOf+"T12:16:00Z";row.completedBy=userId;writes.push("completed");
      }else return r.fulfill({status:400,json:{error:"Unsupported practice action"}});
    }
    return r.fulfill({json:view()});
  });
  await page.route(/\/api\/search\?/,r=>r.fulfill({json:{status:"ready",results:[]}}));
  await page.route(/\/api\/scouting\/stations(?:\?|$)/,r=>r.request().method()==="POST" ?
    r.fulfill({json:{status:r.request().postDataJSON().action==="release"?"released":"claimed"}}) : r.fallback());
  return {writes, rows};
}
