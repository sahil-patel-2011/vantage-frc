// Full-window edition. The video is the recorded interaction, not screenshots
// with a camera move. Hyperframes adds only the material, chapter cues and mix.
import { execFileSync } from "node:child_process";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { films } from "./story.mjs";

if (!process.argv[2]) throw Error("Specify a new, previously recorded film run.");
const out=resolve(process.argv[2]), hf=process.env.HYPERFRAMES_DIST, brag=process.env.BRAG_SKILL_DIR;
if (!hf || !brag) throw Error("Set HYPERFRAMES_DIST and BRAG_SKILL_DIR.");
const ff=(args,cwd)=>execFileSync("ffmpeg",["-nostdin","-hide_banner","-loglevel","error","-y",...args],{cwd,stdio:"inherit"});
const probe=file=>JSON.parse(execFileSync("ffprobe",["-v","error","-show_streams","-show_format","-of","json",file],{encoding:"utf8"}));
const ts=t=>new Date(Math.round(t*1000)).toISOString().slice(11,23);
const escape=s=>s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
const numbers = n => String(n).padStart(2,"0");

const variants=["promo","tutorial","marketing","marketing-phone"];
if(process.argv[3] && !variants.includes(process.argv[3]))throw Error("Unknown film variant");
for (const variant of process.argv[3]?[process.argv[3]]:variants) {
  const phone=variant==="marketing-phone", hero=variant.startsWith("marketing");
  const film=films[hero?"marketing":variant], root=join(out,phone?variant:film.dir), project=join(root,"composition");
  const assets=join(project,"assets"), chapters=join(project,"compositions"), encoded=join(root,"edit-segments"), take=phone?"hero-phone":variant==="tutorial"?"guide":"desktop";
  const source=join(out,"takes",take+(phone?".webm":".mp4"));
  const ledger=JSON.parse(await readFile(join(out,"takes",take+".take.json"),"utf8"));
  const sourceInfo=probe(source).streams.find(s=>s.codec_type==="video");
  if (!phone && (ledger.window.zoom!==1 || sourceInfo.width!==ledger.window.bounds.width*2 ||
    sourceInfo.height!==ledger.window.bounds.height*2)) throw Error("Expected the complete Retina Electron window at 100% zoom");
  await Promise.all([mkdir(assets,{recursive:true}),mkdir(chapters,{recursive:true}),mkdir(encoded,{recursive:true})]);
  await copyFile(join(hf,"vendor/npm/gsap@3.15.0/dist/gsap.min.js"),join(assets,"gsap.min.js"));
  await copyFile(resolve("apps/web/assets/fonts/inter-latin-variable.woff2"),join(assets,"inter.woff2"));
  const [W,H]=phone?[1080,1920]:[1920,1080];
  const [videoW,videoH]=phone?[972,1728]:[1728,972];
  const top=phone?62:28, left=(W-videoW)/2;
  const captions=[],sounds=[],badges=[],segments=[],cuts=[];
  for(const [i,[start,title,,key,spoken]] of film.shots.entries()){
    const end=film.shots[i+1]?.[0]??film.seconds, length=end-start, raw=ledger.chapters.find(c=>c.key===key);
    if(!raw)throw Error(`Missing recorded chapter ${key}`);
    const recorded=raw.end-raw.start;
    // On the short homepage cut remove settled tail time before modestly
    // retiming anything. Never cut the last actual click or scroll result.
    const last=ledger.events.filter(e=>e.t>=raw.start && e.t<=raw.end).at(-1)?.t??raw.start;
    const sourceLength=hero?Math.min(recorded,Math.max(length,last-raw.start+.48)):recorded;
    if(sourceLength/length>1.35 || sourceLength/length<.85) throw Error(`Unnatural playback rate in ${variant}/${key}: ${sourceLength/length}`);
    const file=`part-${numbers(i)}.mp4`;
    ff(["-ss",String(raw.start),"-t",String(sourceLength),"-i",source,"-map","0:v:0","-an",
      "-vf",`setpts=${length/sourceLength}*(PTS-STARTPTS),fps=30,scale=${videoW}:${videoH}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${videoW}:${videoH}:(ow-iw)/2:(oh-ih)/2,setsar=1,tpad=stop_mode=clone:stop_duration=${length},trim=end_frame=${Math.round(length*30)}`,
      "-c:v","libx264","-threads","3","-crf","15","-preset","fast","-pix_fmt","yuv420p","-movflags","+faststart",file],encoded);
    const count=Number(probe(join(encoded,file)).streams[0].nb_frames);
    if(count!==Math.round(length*30))throw Error(`Unexpected frame count for ${file}: ${count}`);
    segments.push(`file '${file}'`);cuts.push({key,start,end,rawStart:raw.start,rawEnd:raw.start+sourceLength,rate:sourceLength/length});
    const id=`chapter-${i+1}`;
    const sourceLabel=variant==="promo" && i===film.shots.length-1 ? "Music: Sascha Ende · ende.app · CC BY 4.0" :
      phone?"Vantage · Mobile":hero?"Vantage · Desktop":"Vantage Desktop · Practice workspace";
    // The portrait ribbon is below the phone UI on the homepage on purpose.
    // Social-platform overlays aren't present there; contrast is still audited.
    const inPage=phone?' data-layout-allow-safe-zone="true"':"";
    await writeFile(join(chapters,id+".html"),`<template id="${id}-template"><div id="root" data-composition-id="${id}" data-width="${W}" data-height="${H}" data-duration="${length}">
      <div class="glass" id="${id}-glass"><span class="index"${inPage}>${numbers(i+1)} / ${numbers(film.shots.length)}</span><strong${inPage}>${escape(title)}</strong>
      <span class="source"${inPage}>${sourceLabel}</span></div><script>(function(){const tl=gsap.timeline({paused:true});tl.fromTo("#${id}-glass",{y:5},{y:0,duration:.36,ease:"power3.out"},0);window.__timelines=window.__timelines||{};window.__timelines["${id}"]=tl;})();</script></div></template>`);
    badges.push(`<div id="${id}" class="clip chapter" data-composition-id="${id}" data-composition-src="compositions/${id}.html" data-width="${W}" data-height="${H}" data-start="${start}" data-duration="${length}" data-track-index="1" data-track-kind="graphics"></div>`);
    if(spoken){
      const sound=`voice-${i+1}.wav`,len=Number(probe(join(assets,sound)).format.duration),at=start+.18;
      if(at+len>end)throw Error(`Voice exceeds its filmed slot: ${key}`);
      sounds.push(`<audio id="voice-${i}" class="clip" data-start="${at}" data-duration="${len}" data-track-index="3" data-volume="1" src="assets/${sound}"></audio>`);
      captions.push(`${ts(at)} --> ${ts(at+len)}\n${spoken}`);
    }
  }
  await writeFile(join(encoded,"cuts.txt"),segments.join("\n")+"\n");
  ff(["-f","concat","-safe","1","-i","cuts.txt","-map","0:v:0","-c","copy","-movflags","+faststart",join(assets,"walkthrough.mp4")],encoded);
  if(Number(probe(join(assets,"walkthrough.mp4")).streams[0].nb_frames)!==film.seconds*30)throw Error("Footage lost frames");
  await writeFile(join(root,"edit-map.json"),JSON.stringify({window:ledger.window??null,cuts,kind:ledger.source},null,2));
  if(captions.length)await writeFile(join(root,"captions.vtt"),`WEBVTT\n\n${captions.join("\n\n")}\n`);
  if(variant==="promo"){
    await copyFile(join(brag,"assets/music/happy-beats-business-moves-vol-12-by-ende-dot-app.mp3"),join(assets,"bed.mp3"));
    await copyFile(join(brag,"assets/sfx/ui/click2.ogg"),join(assets,"click.ogg"));
    sounds.push(`<audio id="music" class="clip" data-start="0" data-duration="${film.seconds}" data-track-index="2" data-volume=".105" data-fade-in=".6" data-fade-out="2" src="assets/bed.mp3"></audio>`);
    const taps=["Select Shop night","Save new pit task","Choose available team 4112"];
    for (const [j,name] of taps.entries()) {
      const event=ledger.events.find(e=>e.detail===name),cut=cuts.find(c=>event && event.t>=c.rawStart && event.t<=c.rawEnd);
      if(!cut)throw Error("Missing recorded click: "+name);
      const t=cut.start+(event.t-cut.rawStart-.105)/cut.rate;
      sounds.push(`<audio id="tap-${j}" class="clip" data-start="${t.toFixed(3)}" data-duration=".06" data-track-index="4" data-volume=".27" src="assets/click.ogg"></audio>`);
    }
  }
  // Only the thin caption shelf is glass. It has its own margin outside the
  // application frame; the app, native title bar and edge-to-edge scroll never move.
  const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escape(film.title)}</title>
    <script src="assets/gsap.min.js"></script><style>
    @font-face{font-family:VantageInter;src:url('assets/inter.woff2') format('woff2');font-weight:100 900}
    *{box-sizing:border-box}body,html{width:${W}px;height:${H}px;margin:0}#main{position:relative;width:${W}px;height:${H}px;overflow:hidden;font-family:VantageInter,sans-serif}
    .ground{position:absolute;inset:0;background:#233244;background-image:radial-gradient(ellipse at 18% 110%,#52646e 0%,transparent 52%),radial-gradient(ellipse at 95% 0%,#384967 0%,transparent 54%)}
    .window-shadow,#walkthrough{position:absolute;left:${left}px;top:${top}px;width:${videoW}px;height:${videoH}px;border-radius:${phone?28:13}px}
    .window-shadow{background:#e8e9eb;box-shadow:0 12px 30px #0e162a50,0 0 0 1px #ffffff42}
    #walkthrough{object-fit:contain;z-index:1}.chapter{position:absolute;inset:0;pointer-events:none;z-index:2}
    .glass{position:absolute;left:${left}px;right:${left}px;top:${phone?1810:1013}px;height:${phone?63:51}px;display:flex;align-items:center;gap:18px;padding:0 22px;
      background:rgba(20,33,48,.67);backdrop-filter:blur(16px) saturate(115%);border:1px solid rgba(255,255,255,.28);border-radius:16px;
      box-shadow:inset 0 1px 0 #ffffff17;color:#fff;font-size:${phone?32:29}px;font-weight:500;line-height:1.12}
    .index{color:#d2e0eb;font-variant-numeric:tabular-nums}.glass strong{font-weight:550}.source{margin-left:auto;color:#e3eaf0;font-size:${phone?28:28}px}
    </style></head><body><main id="main" data-composition-id="main" data-width="${W}" data-height="${H}" data-fps="30" data-start="0" data-duration="${film.seconds}">
    <div class="ground"></div><div class="window-shadow"></div>
    <video id="walkthrough" class="clip" data-start="0" data-duration="${film.seconds}" data-track-index="0" muted playsinline src="assets/walkthrough.mp4"></video>
    ${badges.join("\n")}${sounds.join("\n")}</main>
    <script>window.__timelines=window.__timelines||{};window.__timelines.main=gsap.timeline({paused:true});</script></body></html>`;
  await writeFile(join(project,"index.html"),html);
  console.log(variant,`${film.seconds}s; entire source ${sourceInfo.width}×${sourceInfo.height} inside ${videoW}×${videoH}; no crop`);
}
