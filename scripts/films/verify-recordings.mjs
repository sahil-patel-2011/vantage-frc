// Verify the encoded picture, not just its metadata. Cropped, zoomed or
// accidentally frozen footage must not pass as a native desktop recording.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { films } from "./story.mjs";

if(!process.argv[2])throw Error("Specify a finished full-window film directory.");
const out=resolve(process.argv[2]);
const ff=args=>execFileSync("ffmpeg",["-nostdin","-v","error",...args],{maxBuffer:24e6});
const probe=f=>JSON.parse(execFileSync("ffprobe",["-v","error","-show_streams","-show_format","-of","json",f],{encoding:"utf8"}));
const read=p=>JSON.parse(readFileSync(p,"utf8"));
function frame(file,time,filter){
  return ff([...(time==null?[]:["-ss",time.toFixed(5)]),"-i",file,"-map","0:v:0","-frames:v","1","-vf",filter+",format=gray","-f","rawvideo","pipe:1"]);
}
function compare(a,b){
  assert.equal(a.length,b.length);assert.ok(a.length);
  let aa=0,bb=0,ab=0,x=0,y=0,moved=0;
  for(let i=0;i<a.length;i++){aa+=a[i]**2;bb+=b[i]**2;ab+=a[i]*b[i];x+=a[i];y+=b[i];if(Math.abs(a[i]-b[i])>12)moved++;}
  return {r:(ab-x*y/a.length)/Math.sqrt((aa-x*x/a.length)*(bb-y*y/a.length)),moved:moved/a.length};
}
for(const variant of ["promo","tutorial","marketing","marketing-phone"]){
  const phone=variant==="marketing-phone",hero=variant.startsWith("marketing"),def=films[hero?"marketing":variant];
  const root=join(out,variant==="promo"?"":variant),master=join(root,"brag.mp4"), video=join(root,"composition/assets/walkthrough.mp4");
  const take=read(join(out,"takes",(phone?"hero-phone":variant==="tutorial"?"guide":"desktop")+".take.json"));
  const edit=read(join(root,"edit-map.json")),meta=probe(master);
  assert.equal(Number(meta.streams[0].nb_frames),def.seconds*30);assert.equal(Number(meta.format.duration),def.seconds);
  assert.equal(meta.streams.some(s=>s.codec_type==="audio"),!hero);
  const size=phone?"scale=216:384":"scale=384:216";
  if(phone){
    const raw=frame(join(out,"takes/hero-phone.webm"),.20,size);
    const actual=frame(join(out,"takes/hero-phone-viewport.png"),null,size);
    assert.ok(compare(raw,actual).r>.985,"The encoder padded or cropped the actual phone viewport");
  }
  const appFrame=t=>frame(master,t,(phone?"crop=972:1728:54:62":"crop=1728:972:96:28")+","+size);
  const poster=compare(frame(master,null,size),frame(join(root,"brag.jpg"),null,size));
  assert.ok(poster.r>.994,`${variant}: idle poster differs from frame zero`);
  const similarity=edit.cuts.map(c=>{
    const t=c.start+Math.min(1.7,(c.end-c.start)*.5);
    return compare(appFrame(t),frame(video,t,size)).r;
  });
  assert.ok(Math.min(...similarity)>.96,`${variant}: window framing or playback differs (${similarity})`);
  const scroll=take.events.find(e=>e.action==="wheel");
  const cut=edit.cuts.find(c=>scroll && scroll.t>=c.rawStart && scroll.t<=c.rawEnd);
  assert.ok(cut,`${variant}: no filmed scroll`);
  const t=cut.start+(scroll.t-cut.rawStart)/cut.rate;
  const motion=compare(appFrame(Math.max(cut.start,t-1.6)),appFrame(t+.1)).moved;
  assert.ok(motion>.012,`${variant}: task rows did not visibly move through the window`);
  if(variant==="promo")assert.deepEqual(take.writes,["created","completed"]);
  if(!phone)assert.equal(take.window.zoom,1);
  console.log(variant,`${def.seconds}s; lowest full-frame correlation ${Math.min(...similarity).toFixed(4)}; scroll changed ${(100*motion).toFixed(1)}% of sampled pixels; poster ${poster.r.toFixed(4)}`);
}
