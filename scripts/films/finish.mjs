import { execFileSync } from "node:child_process";
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import sharp from "sharp";
import { films } from "./story.mjs";

const out=resolve(process.argv[2] || "brag-output"), web=resolve("apps/web/public/films");
await mkdir(web,{recursive:true});
const ff=(args)=>execFileSync("ffmpeg",["-nostdin","-hide_banner","-loglevel","error","-y",...args],{stdio:"inherit"});
const probe=f=>JSON.parse(execFileSync("ffprobe",["-v","error","-show_streams","-show_format","-of","json",f],{encoding:"utf8"}));
const voiceCredit="Narration: Kokoro af_heart.";
const musicCredit="Music: Happy Beats / Business Moves, Vol. 12, Sascha Ende (ende.app), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/); excerpt, mixed and faded. Click: Kenney (CC0).";
for(const [kind,posterAt] of [["promo",2.3],["tutorial",1.65],["marketing",1.4],["marketing-phone",1.4]]) {
  const isHero=kind.startsWith("marketing"), voiced=!isHero, phone=kind==="marketing-phone";
  const film=films[isHero?"marketing":kind], dir=join(out,kind==="promo"?"":kind);
  const raw=join(dir,"brag.raw.mp4"), poster=join(dir,"brag.jpg"), master=join(dir,"brag.mp4");
  const meta=probe(raw), vs=meta.streams.find(s=>s.codec_type==="video"), [w,h]=phone?[1080,1920]:[1920,1080];
  if(vs.width!==w||vs.height!==h||vs.r_frame_rate!=="30/1"||Number(vs.nb_frames)!==30*film.seconds) throw Error(`Unexpected ${kind} render: ${JSON.stringify(vs)}`);
  ff(["-ss",String(posterAt),"-i",raw,"-frames:v","1","-q:v","2",poster]);
  // Replace only the first frame; keep the media clock intact for the captions.
  const args=["-i",raw,"-framerate","30","-i",poster,...(voiced?["-i",join(dir,"captions.vtt")]:[]),
    "-filter_complex","[1:v]format=rgb24,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setsar=1,trim=end_frame=1,setpts=PTS-STARTPTS[p];[0:v]trim=start_frame=1,setpts=PTS-STARTPTS[t];[p][t]concat=n=2:v=1:a=0,setpts=N/(30*TB)[v]","-map","[v]"];
  if(voiced) args.push("-map","0:a:0","-map","2:s:0","-c:s","mov_text","-metadata:s:s:0","language=eng",
    "-af","loudnorm=I=-16:LRA=7:TP=-1.5","-ar","48000","-c:a","aac","-b:a","144k");
  else args.push("-an");
  args.push("-r","30","-c:v","libx264","-threads","4","-preset","medium","-crf","17","-pix_fmt","yuv420p",
    "-colorspace","bt709","-color_primaries","bt709","-color_trc","bt709","-color_range","tv",
    "-metadata","title="+film.title,"-metadata","artist=Vantage","-metadata","comment="+(kind==="promo"?`${voiceCredit} ${musicCredit}`:voiced?voiceCredit:"Silent practice-workspace walkthrough."),
    "-movflags","+faststart",master);
  ff(args);
  const produced=probe(master), video=produced.streams.find(s=>s.codec_type==="video");
  if(video.nb_frames!==vs.nb_frames || produced.streams.some(s=>s.codec_type==="audio")!==voiced ||
    (voiced && !produced.streams.some(s=>s.codec_type==="subtitle"))) throw Error(`Tracks or timing changed in ${master}`);
  if(kind!=="promo"){
    const slug=isHero?`field-to-shop${phone?"-phone":""}`:"navigate-vantage";
    const webWidth=phone?576:1280;
    ff(["-i",master,"-map","0:v:0",...(voiced?["-map","0:a:0","-c:a","copy"]:["-an"]),"-vf",`scale=${webWidth}:-2:flags=lanczos`,
      "-c:v","libx264","-threads","4","-crf","23","-preset","slow","-pix_fmt","yuv420p","-movflags","+faststart",join(web,slug+".mp4")]);
    await sharp(poster).resize({width:webWidth}).webp({quality:86}).toFile(join(web,slug+".webp"));
    if(voiced) await copyFile(join(dir,"captions.vtt"),join(web,"navigate-vantage.en.vtt"));
  }
  console.log(kind,w,h,`${video.nb_frames} frames`,produced.streams.map(s=>s.codec_name).join("/"));
}
await writeFile(join(out,"share-copy.txt"),"Six robots on the field. See which one needs a scout, read the matchup before queue, then switch to the shop board for the next build night. That’s Vantage for FRC teams.\n");
await writeFile(join(out,"credits.txt"),`${voiceCredit}\n${musicCredit}\nProduct footage: Vantage practice workspace and publicly archived 2026 GRITS lineups. The score sheet is a replay, not an actual result or accuracy claim.\n`);
execFileSync("zip",["-q","-j",join(out,"Vantage-share-kit.zip"),...["brag.mp4","brag.jpg","captions.vtt","share-copy.txt","credits.txt"].map(n=>join(out,n))]);
