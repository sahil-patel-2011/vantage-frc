import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { _electron, chromium, expect, type Browser, type ElectronApplication, type Locator, type Page } from "@playwright/test";
import sharp from "sharp";
import { tourPaths } from "../marketing/tour-workspace";
import { filmWorkspace, handoff } from "./practice-tasks";
import { fullWorkspaceStills } from "../marketing/full-workspace-stills";

const origin=process.env.PLAYWRIGHT_BASE_URL??"";
if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) throw Error("Use the database-free loopback preview.");
if(!process.argv[2] || !["desktop","phone"].includes(process.argv[3]??"")) throw Error("Usage: live-capture.ts NEW_OUTPUT desktop|phone [--rehearse|--gallery]");
const dir=resolve(process.argv[2],"takes"), mobile=process.argv[3]==="phone", rehearse=process.argv.includes("--rehearse");
const sec=()=>performance.now()/1000;
const pause=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms));

async function decorate(p:Page) {
  // Only film chrome is hidden; the cursor is painted from actual browser input.
  await p.addInitScript(()=>{
    document.addEventListener("DOMContentLoaded",()=>{
      const style=document.createElement("style");
      style.textContent=`nextjs-portal{display:none!important}#v-film-pointer{position:fixed;left:0;top:0;width:19px;height:26px;z-index:2147483647;pointer-events:none;display:none;transform-origin:0 0;filter:drop-shadow(0 1px 1.5px #0005)}#v-film-pointer svg{display:block;width:100%;height:100%;transform-origin:0 0;transition:scale 90ms ease-out}#v-film-pointer[data-down] svg{scale:.86}`;
      document.head.append(style);
      const tip=document.createElement("div");tip.id="v-film-pointer";tip.setAttribute("aria-hidden","true");
      tip.innerHTML='<svg viewBox="0 0 24 32"><path d="M2 2l18 15-9 1 4.5 9-4.1 2-4.2-9L2 25z" fill="#19202a" stroke="#fff" stroke-width="1.7" stroke-linejoin="round"/></svg>';
      document.body.append(tip);
      document.addEventListener("pointermove",e=>{tip.style.display="block";tip.style.transform=`translate3d(${e.clientX}px,${e.clientY}px,0)`;},true);
      document.addEventListener("pointerdown",()=>tip.setAttribute("data-down",""),true);
      document.addEventListener("pointerup",()=>tip.removeAttribute("data-down"),true);
    },{once:true});
  });
}

type Native = {id:string;pid:number;bounds:{width:number;height:number};content:{width:number;height:number};zoom:number};
async function nativeRecording(bin:string,n:Native,file:string) {
  const proc=spawn(bin,[n.id,String(n.pid),file],{stdio:["pipe","pipe","inherit"]});
  const stopped=once(proc,"exit"), ready=once(proc.stdout,"data").then(([b])=>{
    if(!String(b).includes("READY")) throw Error("Unexpected native recorder response");
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([ready,stopped.then(()=>{throw Error("Native recorder exited before its first frame");}),
      new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error("Timed out starting native capture")),18000);})]);
  } catch(e) {proc.kill();throw e;} finally {clearTimeout(timer);}
  return async()=>{proc.stdin.end("\n");const [code]=await stopped;if(code!==0)throw Error(`Native recorder exited ${code}`);};
}

async function run() {
  await mkdir(dir,{recursive:true});
  const profile=await mkdtemp(join(tmpdir(),"vantage-desktop-film-"));
  let desktop:ElectronApplication|null=null,browser:Browser|null=null;
  try {
    if(mobile){
      // Both compositor and device must be Retina; otherwise Chromium puts
      // a 396px picture inside a padded 792px video.
      browser=await chromium.launch({args:["--force-device-scale-factor=2"]});
    }else{
      desktop=await _electron.launch({args:[resolve("scripts/films/electron-session.cjs"),`--user-data-dir=${profile}`,`vantage-frc://open${tourPaths.home}`],
        env:{...process.env,VANTAGE_URL:origin,VANTAGE_FILM_PROFILE:profile}});
    }
    const p=desktop?await desktop.firstWindow():await browser!.newPage({viewport:{width:396,height:704},deviceScaleFactor:2,isMobile:true,hasTouch:true,locale:"en-US",timezoneId:"America/New_York"});
    p.setDefaultTimeout(11000);
    let native:Native|undefined;
    if(desktop) {
      await expect(p.getByRole("heading",{name:"Set up this computer"})).toBeVisible();
      native=await desktop.evaluate(({BrowserWindow,app,systemPreferences})=>{
        const w=BrowserWindow.getAllWindows()[0]!;
        if(app.getName()!=="Vantage" || systemPreferences.getMediaAccessStatus("screen")!=="granted") throw Error("Window capture permission is required for the native desktop take.");
        w.setContentSize(1408,760);w.center();w.webContents.setZoomFactor(1);
        return {id:w.getMediaSourceId().split(":")[1]!,pid:process.pid,bounds:w.getBounds(),content:w.getContentBounds(),zoom:w.webContents.getZoomFactor()};
      });
      await p.getByText("Light",{exact:true}).click();
      await p.getByRole("button",{name:"Continue"}).click();
      await p.waitForURL(/gate\.html/);
    }
    const state=await filmWorkspace(p,origin);
    await decorate(p);
    if(desktop) {
      // Isolated UI fixtures only. Neither marker is a production session and
      // every product API response is intercepted by the practice transport.
      await desktop.evaluate(async({BrowserWindow},url)=>{
        const ses=BrowserWindow.getAllWindows()[0]!.webContents.session;
        await ses.cookies.set({url,name:"vantage-e2e-session",value:"authenticated",httpOnly:true});
        await ses.cookies.set({url,name:"better-auth.session_token",value:"noncredential-loopback-visual-fixture",httpOnly:true});
      },origin);
    } else await p.goto(origin+tourPaths.home);
    const board=p.getByTestId("dash-board-chip"), tasks=p.getByTestId("home-tasks");
    const places=()=>p.getByRole("navigation",{name:"Places"}).filter({visible:true}).first();
    const home=()=>places().getByRole("link",{name:"Home",exact:true});
    await expect(board).toHaveText("Field crew",{timeout:20000});
    await expect(tasks.getByText("Check bumper mounts",{exact:true})).toBeVisible();
    if(process.argv.includes("--gallery")){
      const capture=native?async()=>{
        const path=join(profile,"selected-window.png");
        const ref=await sharp(await p.screenshot()).removeAlpha().resize(176,95,{fit:"fill"}).grayscale().raw().toBuffer();
        // The WindowServer can briefly have the old backing surface after a
        // route change. Compare its *content* to the renderer before accepting
        // the complete window image, including the native bar.
        for(let i=0;i<6;i++){
          await pause(180);
          execFileSync("/usr/sbin/screencapture",["-x","-o",`-l${native.id}`,path]);
          const bytes=await readFile(path), info=await sharp(bytes).metadata(), scale=info.width!/native.bounds.width;
          const height=Math.round(native.content.height*scale);
          const test=await sharp(bytes).removeAlpha()
            .extract({left:0,top:info.height!-height,width:info.width!,height})
            .resize(176,95,{fit:"fill"}).grayscale().raw().toBuffer();
          let diff=0;for(let j=0;j<ref.length;j++)diff+=Math.abs(test[j]!-ref[j]!);
          if(test.length===ref.length && diff/ref.length<2.8)return bytes;
        }
        throw Error(`Native window has not painted ${new URL(p.url()).pathname}`);
      }:()=>p.screenshot({animations:"disabled"});
      await fullWorkspaceStills(p,origin,resolve(process.argv[2],"gallery"),mobile,capture);
      return;
    }
    let px=320,py=110,zero=sec(),segmentTime=sec();
    let events:{t:number;action:string;detail:string}[]=[];
    const log=(action:string,detail:string)=>{events.push({t:+(sec()-zero).toFixed(3),action,detail});};
    async function move(x:number,y:number) {
      const n=rehearse?2:24,ox=px,oy=py;
      for(let j=1;j<=n;j++){const f=(1-Math.cos(Math.PI*j/n))/2;await p.mouse.move(ox+(x-ox)*f,oy+(y-oy)*f);if(!rehearse)await pause(15);}
      px=x;py=y;
    }
    async function point(l:Locator) {
      await l.waitFor({state:"visible"});
      const outside=await l.evaluate(el=>{const b=el.getBoundingClientRect();return b.top<63 || b.bottom>innerHeight-8;});
      if(outside){await l.evaluate(el=>el.scrollIntoView({block:"center",behavior:"smooth"}));await pause(650);}
      const b=await l.boundingBox();if(!b)throw Error("Control disappeared");
      await move(b.x+b.width*.5,b.y+b.height*.5);
    }
    async function click(l:Locator,label:string) {
      await point(l);await l.click({delay:rehearse?0:105});log("click",label);
    }
    async function type(l:Locator,text:string) {await click(l,"Focus entry");await l.pressSequentially(text,{delay:rehearse?2:78});log("type",text);}
    async function wheel(delta:number) {
      const from=await p.evaluate(()=>scrollY);
      const n=rehearse?5:34;let sent=0;
      for(let j=1;j<=n;j++){const target=Math.round(delta*(1-Math.cos(Math.PI*j/n))/2);await p.mouse.wheel(0,target-sent);sent=target;await pause(rehearse?14:35);}
      await pause(120);const to=await p.evaluate(()=>scrollY);log("wheel",`${Math.round(from)} → ${Math.round(to)} px`);return Math.abs(to-from);
    }
    const when=async(t:number)=>{if(!rehearse)await pause(Math.max(0,(segmentTime+t-sec())*1000));};
    async function searchCalendar(){
      await click(p.locator(".app-topbar-search:visible").first(),"Open Search");
      const dialog=p.getByRole("dialog",{name:/Search Vantage|Menu and search/});
      const input=dialog.getByRole("combobox");await type(input,"calendar");
      const result=dialog.getByRole("option").filter({hasText:/Calendar/}).first();
      await expect(result).toHaveAttribute("href",/calendar/);await pause(rehearse?60:450);
      await click(result,"Open Calendar result");await expect(p).toHaveURL(/calendar/);
      await click(p.getByRole("button",{name:"List",exact:true}),"Show agenda");
      await expect(p.getByText("Drive-team briefing",{exact:true}).first()).toBeVisible();
    }
    const recordingBin=join(profile,"window-recorder");
    if(desktop&&!rehearse)execFileSync("xcrun",["swiftc","-O","-parse-as-library",resolve("scripts/films/record-window.swift"),"-o",recordingBin]);
    async function take(name:string, actions: [string,number,()=>Promise<void>][]){
      const stem=name+(mobile?"-phone":"");
      let stop:()=>Promise<void>=async()=>{};
      if(!rehearse){
        if(native)stop=await nativeRecording(recordingBin,native,join(dir,stem+".mp4"));
        else{
          await p.screenshot({path:join(dir,stem+"-viewport.png")});
          await p.screencast.start({path:join(dir,stem+".webm"),size:{width:792,height:1408}});stop=()=>p.screencast.stop();
        }
      }
      zero=sec();events=[];const chapters=[];
      try{
        await pause(rehearse?10:500);
        for(const [key,seconds,action] of actions){
          segmentTime=sec();const start=segmentTime-zero;
          console.log(stem,key);await action();await when(seconds);
          chapters.push({key,start,end:sec()-zero,seconds});
        }
        await pause(rehearse?10:550);
      }finally{await stop();}
      const evidence={source:native?"Vantage Electron / ScreenCaptureKit single window":"Responsive Vantage / Chromium",window:native,chapters,events,writes:[...state.writes]};
      await writeFile(join(dir,stem+(rehearse?".rehearsal":".take")+".json"),JSON.stringify(evidence,null,2));
    }
    const switching=async()=>{
      await when(.55);await click(board,"Open Field crew board menu");await when(2.4);
      await click(p.getByRole("menuitemradio",{name:"Shop night"}),"Select Shop night");
      await expect(board).toHaveText("Shop night");await point(tasks.getByRole("link",{name:"All tasks"}));
    };
    const openTasks=async()=>{
      await when(.65);await click(tasks.getByRole("link",{name:"All tasks"}),"Open full task list");
      await expect(p.locator(".todos-card")).toHaveCount(state.rows.length);
      await point(p.getByLabel("Show tasks"));
    };
    const exploreTasks=async()=>{
      await move(mobile?230:956,mobile?441:510);await when(.65);
      if(await wheel(mobile?730:770)<250)throw Error("Task list did not actually scroll");
      const detail=p.locator(".todos-card").filter({hasText:"Test the gripper release"}).locator("summary").first();
      await when(2.9);await click(detail,"Inspect gripper task details");await expect(detail.locator("..")).toHaveAttribute("open","");
      await when(5.35);await click(detail,"Close task details");await when(6.6);await wheel(-1220);
    };
    const field=async()=>{await when(.5);await point(p.getByRole("group",{name:"Projected score"}));await when(3.0);await point(tasks.getByText("Check bumper mounts",{exact:true}));};
    const create=async()=>{
      const form=p.locator("form.todos-create");
      await when(.8);await type(form.getByPlaceholder("Add a team task…"),handoff);await when(5.0);
      await click(form.getByRole("button",{name:"Add task",exact:true}),"Save new pit task");
      const row=p.locator(".todos-card").filter({has:p.getByText(handoff,{exact:true})});
      await expect(row).toBeVisible();await when(7.0);await point(row.getByRole("button",{name:"Mark done"}));log("verified","Task created and visible");
    };
    const complete=async()=>{
      const row=p.locator(".todos-card").filter({has:p.getByText(handoff,{exact:true})});
      await when(1.0);await click(row.getByRole("button",{name:"Mark done"}),"Complete the saved task");
      const reopen=row.getByRole("button",{name:"Reopen"});await expect(reopen).toBeVisible();
      await when(2.7);await point(reopen);await expect(row.locator(".todos-card-meta")).toContainText("Done");
      if(state.writes.join(",")!=="created,completed")throw Error("Missing practice acknowledgments");
      log("verified","Same saved task is Done");
    };
    const selectSeat=async()=>{
      const scout=p.getByRole("complementary",{name:"Sidebar"}).getByRole("link",{name:"Scout",exact:true});
      await when(.4);await click(scout,"Open pinned Scout");
      const covered=p.getByRole("button",{name:/Scout team 6772,.*Currently scouting/});
      await expect(covered).toBeEnabled();await point(covered);await when(4.0);
      await click(p.getByRole("button",{name:/^Scout team 4112,/}),"Choose available team 4112");
      await expect(p.getByRole("group",{name:"Robot you are scouting"})).toContainText("4112");
      log("verified","Qual 32 · team 4112 · Red 3");
    };
    const back=async()=>{await when(.55);await click(home(),"Return Home");await expect(board).toHaveText("Shop night");await expect(tasks).not.toContainText(handoff);};
    if(mobile){
      await take("hero",[["field",6,field],["switch",6,switching],["open",5,openTasks],["scroll",8,exploreTasks]]);
    } else {
      await take("desktop",[["field",8,field],["switch",7,switching],["open",6,openTasks],["scroll",9,exploreTasks],
        ["create",12,create],["complete",8,complete],["seat",10,selectSeat],["calendar",9,searchCalendar],["home",5,back]]);
      await take("guide",[
        ["places",10,async()=>{await when(.6);await point(places().getByRole("link",{name:"Team",exact:true}));await when(3.8);
          await click(p.getByRole("complementary",{name:"Sidebar"}).getByRole("link",{name:"Tasks",exact:true}),"Open pinned Tasks");
          await expect(p.locator(".todos-card")).toHaveCount(state.rows.length);}],
        ["inspect",10,exploreTasks],["calendar",12,searchCalendar],["home",8,back],
      ]);
    }
  }finally{
    try {if(desktop)await desktop.close();if(browser)await browser.close();}
    finally {await rm(profile,{recursive:true,force:true,maxRetries:3});}
  }
}
void run().catch(error=>{console.error(error);process.exitCode=1;});
