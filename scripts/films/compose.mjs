// Generate *editable, self-contained* Hyperframes projects. No runtime network assets.
import { execFileSync } from "node:child_process";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import sharp from "sharp";
import { films } from "./story.mjs";

const out = resolve(process.argv[2] || "brag-output");
const hf = process.env.HYPERFRAMES_DIST, brag = process.env.BRAG_SKILL_DIR;
if (!hf || !brag) throw Error("Set HYPERFRAMES_DIST and BRAG_SKILL_DIR (see README).");
const inputs = join(out, "captures");
const marks = await Promise.all(["points.json","points-phone.json"].map(async n => JSON.parse(await readFile(join(inputs,n),"utf8"))));
const esc = s => s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
const timestamp = t => new Date(Math.round(t*1000)).toISOString().slice(11,23);
const duration = f => +execFileSync("ffprobe",["-v","error","-show_entries","format=duration","-of","csv=p=0",f],{encoding:"utf8"}).trim();
const cursor = `<svg viewBox="0 0 42 56" width="38" height="50" aria-hidden="true"><path d="M4 3l34 26-17 2 7 15-8 4-7-17-9 10z" fill="#14243a" stroke="white" stroke-width="3" stroke-linejoin="round"/></svg>`;
const music = "happy-beats-business-moves-vol-12-by-ende-dot-app.mp3";

for (const variant of ["promo","tutorial","marketing","marketing-phone"]) {
  const phone = variant.endsWith("-phone"), hero = variant.startsWith("marketing");
  const film = films[hero ? "marketing" : variant];
  const project = join(out, phone ? variant : film.dir, "composition");
  const assets = join(project,"assets"), scenes=join(project,"compositions");
  await Promise.all([mkdir(assets,{recursive:true}),mkdir(scenes,{recursive:true})]);
  const pub=resolve("apps/web/public");
  await Promise.all([
    copyFile(join(hf,"vendor/npm/gsap@3.15.0/dist/gsap.min.js"),join(assets,"gsap.min.js")),
    copyFile(resolve("apps/web/assets/fonts/inter-latin-variable.woff2"),join(assets,"inter.woff2")),
    ...["vantage-logo.svg","vantage-logo-dark.svg"].map(n=>copyFile(join(pub,n),join(assets,n))),
  ]);
  const [W,H] = phone ? [1080,1920] : [1920,1080];
  const hosts=[], sounds=[], captions=[];
  for (const [i,shot] of film.shots.entries()) {
    const [start,title,sub,kind,spoken]=shot, id=`${variant}-s${i+1}`;
    const end=film.shots[i+1]?.[0]??film.seconds, d=end-start;
    const dark=variant==="promo" && (i===0 || kind==="brand");
    const ground=dark?"#14243a":"#f5f5f7", ink=dark?"#ffffff":"#14243a", muted=dark?"#c5d5e8":"#45556a";
    const label=hero?"Dashboard walkthrough":variant==="tutorial"?"Navigation guide":"Match day";
    const brand=dark?"vantage-logo-dark.svg":"vantage-logo.svg";
    const stage = phone ? {x:54,y:510,w:972,h:1250} : hero ? {x:80,y:173,w:1760,h:811} : {x:770,y:200,w:1030,h:683};
    const images=[], tweens=[];
    async function picture(file, opts={}) {
      const {fraction=1, offsetX=0, offsetY=0, fractionW=1, mark, number=0, swap, at, size=1, left=0, top=0}=opts;
      const src=join(inputs,`${file}.webp`), meta=await sharp(src).metadata();
      const h=Math.round(meta.height*fraction), w=Math.round(meta.width*fractionW);
      const name=`${kind}-${number}.webp`;
      await sharp(src).extract({left:Math.round(offsetX*meta.width),top:Math.round(offsetY*meta.height),width:w,height:h}).webp({quality:94}).toFile(join(assets,name));
      const scale=Math.min((stage.w-52)/w,(stage.h-52)/h)*size;
      const iw=Math.round(w*scale), ih=Math.round(h*scale);
      const x=Math.round((stage.w-iw)/2)+left,y=Math.round((stage.h-ih)/2)+top;
      const node=`${id}-art${number}`;
      const pt=mark ? marks[file.endsWith("-phone")?1:0][mark] : null;
      const pointer=pt?`<span id="${node}-cursor" class="pointer" style="left:${Math.round((pt[0]-offsetX)*iw/fractionW)}px;top:${Math.round((pt[1]-offsetY)*ih/fraction)}px">${cursor}</span>`:"";
      images.push(`<div class="art" id="${node}" style="left:${x}px;top:${y}px;width:${iw}px;height:${ih}px"><img src="assets/${name}" width="${iw}" height="${ih}" alt="">${pointer}</div>`);
      if (swap !== undefined) {
        tweens.push(`tl.fromTo("#${node}",{opacity:0,y:14},{opacity:1,y:0,duration:.32,ease:"power3.out"},${swap});`);
      } else {
        tweens.push(`tl.fromTo("#${node}",{y:15,scale:.98},{y:0,scale:1,duration:.55,ease:"power3.out"},0);`);
      }
      if (at !== undefined) tweens.push(`tl.to("#${node}",{opacity:0,duration:.18},${at});`);
      if (pointer) {
        const t=opts.click??d-.62;
        tweens.push(`tl.fromTo("#${node}-cursor",{opacity:0,x:45,y:52},{opacity:1,x:0,y:0,duration:.55,ease:"power2.out"},${t-.62});
          tl.to("#${node}-cursor",{scale:.83,duration:.09,yoyo:true,repeat:1},${t});`);
      }
    }
    if(hero) {
      const suffix=phone?"-phone":"";
      const crop=phone?{offsetY:.08,fraction:.83}:{offsetX:.189,offsetY:.19,fractionW:.802,fraction:.61};
      if(i===0) await picture(`field${suffix}`,{...crop,mark:"field"});
      else if(i===1) {
        await picture(`open${suffix}`,{...crop,at:.62});
        await picture(`board-context${suffix}`,{number:1,swap:.62,mark:"board-context"});
      } else await picture(`shop${suffix}`,crop);
    } else if (kind==="stations") {
      await picture("stations",{mark:"stations",click:4.34});
    } else if(kind==="robot") {
      await picture("robot-phone");
    } else if(kind==="score") {
      await picture("score",{fraction:.73});
    } else if(kind==="tasks") {
      await picture("tasks",{fraction:.64});
    } else if(kind==="rail") {
      await picture("rail");
    } else if(kind==="phone") {
      await picture("field-phone",{offsetY:.7,fraction:.3,at:1.9});
      await picture("topbar-phone",{number:1,swap:1.9,mark:"topbar",click:3.75,at:3.9});
      await picture("menu-phone",{number:2,swap:3.9,fraction:.59});
    } else if(kind==="search") {
      await picture("typing-phone",{fraction:.39,at:.64});
      await picture("search-phone",{number:1,swap:.64,fraction:.39,mark:"search",click:5.95});
    } else if(kind==="agenda") {
      await picture("agenda-phone",{at:2.8});
      await picture("dock-phone",{number:1,swap:2.8,mark:"dock",click:4.05,at:4.22});
      await picture("returned-phone",{number:2,swap:4.22,fraction:.43});
    }
    const counter=`${String(i+1).padStart(2,"0")} / ${String(film.shots.length).padStart(2,"0")}`;
    const copy=kind==="brand"
      ? `<div class="endcopy"><h1>${esc(title).replace("\n","<br>")}</h1><p>${esc(sub)}</p></div>`
      : `<div class="copy"><p class="kicker">${hero?"Saved boards":variant==="tutorial"?"Getting started":"For FRC teams"}</p><h1>${esc(title)}</h1><p class="description">${esc(sub)}</p></div>
         <div class="plate">${images.join("")}</div>`;
    const foot=kind==="brand"?"Music: Sascha Ende · ende.app · CC BY 4.0":variant==="promo"?"Practice workspace   /   2026 GRITS replay":"Practice workspace";
    const css=`
      @font-face{font-family:VantageInter;src:url('assets/inter.woff2') format('woff2');font-weight:100 900}
      #root{position:absolute;inset:0;background:${ground};color:${ink};font-family:VantageInter,sans-serif}
      .filmstage{position:absolute;inset:0;background:${ground};color:${ink};overflow:hidden;font-family:VantageInter,sans-serif}
      .filmstage *{box-sizing:border-box}.filmstage p,.filmstage h1{margin:0}
      .mast{position:absolute;left:${phone?64:112}px;right:${phone?64:112}px;top:${phone?90:63}px;height:71px;display:flex;align-items:flex-start;justify-content:space-between;border-bottom:2px solid ${dark?"#465a72":"#d4dae1"}}
      .mast img{width:242px;height:48px;object-fit:contain;object-position:left}.mast span{font-size:30px;font-weight:550;color:${muted}}
      .copy{position:absolute;left:${phone?68:112}px;${hero?`top:${phone?234:155}px;width:${phone?944:1696}px;`:"top:282px;width:610px;"}}
      .kicker{font-size:${phone?32:30}px;font-weight:550;color:${muted}}
      h1{font-size:${phone?98:hero?71:99}px;line-height:1.04;font-weight:600;letter-spacing:-.043em;text-wrap:balance}
      .copy h1{margin:18px 0 24px}.description,.endcopy p{font-size:${phone?42:42}px;line-height:1.27;font-weight:450;color:${muted};text-wrap:balance}
      ${hero&&!phone?`.copy{display:grid;grid-template-columns:1fr auto;align-items:baseline}.copy .kicker{display:none}.copy h1{margin:8px 0}.copy .description{font-size:32px}`:""}
      .plate{position:absolute;left:${stage.x}px;top:${stage.y}px;width:${stage.w}px;height:${stage.h}px;border:2px solid ${dark?"#425873":"#d4dae1"};border-radius:${phone?34:28}px;background:${dark?"#233b57":"#e7ebef"}}
      .art{position:absolute;transform-origin:center}.art>img{display:block;width:100%;height:100%;border-radius:14px}.pointer{position:absolute;display:block;width:38px;height:50px;transform-origin:top left;opacity:0;pointer-events:none}
      .endcopy{position:absolute;left:154px;top:265px;width:1590px}.endcopy h1{font-size:162px;letter-spacing:-.05em}.endcopy p{margin-top:42px}
      .foot{position:absolute;left:${phone?68:112}px;right:${phone?68:112}px;bottom:${phone?104:69}px;display:flex;justify-content:space-between;align-items:center;font-size:30px;font-weight:500;color:${muted}}
      .progress{height:5px;width:100%;transform-origin:left;background:${dark?"#99c5ff":"#075dcc"}}.time{position:absolute;left:${phone?68:112}px;right:${phone?68:112}px;bottom:${phone?76:45}px;background:${dark?"#45586f":"#d6dbe2"}}
      ${hero?`.mast,.foot,.kicker{display:none}.plate{border:0;background:transparent}.copy{top:${phone?292:36}px;left:${phone?140:112}px;width:${phone?795:1696}px}.copy h1{font-size:${phone?84:72}px;margin:12px 0}.time{bottom:${phone?105:45}px}`:""}
    `;
    tweens.push(`tl.fromTo("#${id}-rule",{scaleX:${i/film.shots.length}},{scaleX:${(i+1)/film.shots.length},duration:${d},ease:"none"},0);`);
    const scene=`<template id="${id}-template"><style>${css}</style><div id="root" data-composition-id="${id}" data-width="${W}" data-height="${H}" data-duration="${d}"><div class="filmstage">
      <header class="mast"><img src="assets/${brand}" alt="Vantage"><span>${label}</span></header>${copy}
      <footer class="foot"><span>${foot}</span><span>${counter}</span></footer><div class="time"><div class="progress" id="${id}-rule"></div></div></div>
      <script>(function(){const tl=gsap.timeline({paused:true});${tweens.join("\n")}window.__timelines=window.__timelines||{};window.__timelines["${id}"]=tl;})();</script></div></template>`;
    await writeFile(join(scenes,`${id}.html`),scene);
    hosts.push(`<div id="${id}" class="clip" data-composition-id="${id}" data-composition-src="compositions/${id}.html" data-start="${start}" data-duration="${d}" data-track-index="0" data-track-kind="graphics" data-width="${W}" data-height="${H}"></div>`);
    if (spoken) {
      const name=`voice-${i+1}.wav`,len=duration(join(assets,name)), at=start+.18;
      if(at+len>end) throw Error(`Narration overruns ${id}`);
      sounds.push(`<audio id="${id}-voice" class="clip" data-start="${at}" data-duration="${len}" data-track-index="3" data-volume="1" src="assets/${name}"></audio>`);
      captions.push(`${timestamp(at)} --> ${timestamp(at+len)}\n${spoken}`);
    }
  }
  if(variant==="promo"){
    await copyFile(join(brag,"assets/music",music),join(assets,"bed.mp3"));
    await copyFile(join(brag,"assets/sfx/ui/click2.ogg"),join(assets,"click.ogg"));
    sounds.push(`<audio id="music" class="clip" data-start="0" data-duration="24" data-track-index="1" data-volume=".13" data-fade-in=".35" data-fade-out="1.2" src="assets/bed.mp3"></audio>`);
    sounds.push(`<audio id="seat-click" class="clip" data-start="4.34" data-duration="${duration(join(assets,"click.ogg"))}" data-track-index="2" data-volume=".4" src="assets/click.ogg"></audio>`);
  }
  if(captions.length) await writeFile(join(project,"..","captions.vtt"),`WEBVTT\n\n${captions.join("\n\n")}\n`);
  const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${film.title}</title>
    <script src="assets/gsap.min.js"></script><style>*{box-sizing:border-box}html,body{margin:0;width:${W}px;height:${H}px;background:#f5f5f7}#main{position:relative;width:${W}px;height:${H}px;overflow:hidden}.clip[data-composition-src]{position:absolute;inset:0}</style></head>
    <body><div id="main" data-composition-id="main" data-start="0" data-fps="30" data-width="${W}" data-height="${H}" data-duration="${film.seconds}">${hosts.join("\n")}${sounds.join("\n")}</div>
    <script>window.__timelines=window.__timelines||{};window.__timelines.main=gsap.timeline({paused:true});</script></body></html>`;
  await writeFile(join(project,"index.html"),html);
  console.log(variant, `${W}×${H}`, film.seconds, "seconds", film.shots.length, "shots");
}
