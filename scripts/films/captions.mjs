import { execFileSync } from "node:child_process";
import { join } from "node:path";

const stamp=t=>new Date(Math.round(t*1000)).toISOString().slice(11,23);

/** Split a longer spoken chapter only at a measured pause near a sentence
 * boundary. Never guess word timings in uninterrupted speech. */
export function measuredCaptions(film,assets) {
  const cues=[];
  film.shots.forEach(([start,,,,spoken],i)=>{
    const raw=execFileSync("ffmpeg",["-nostdin","-v","error","-i",join(assets,`voice-${i+1}.wav`),"-ac","1","-ar","8000","-f","s16le","pipe:1"]);
    const length=raw.length/16000, sentences=spoken.match(/[^.!?]+[.!?]*/g).map(s=>s.trim()).filter(Boolean);
    const total=spoken.split(/\s+/).length,offset=start+.18;
    let quiet=null;
    const pauses=[];
    for(let j=0;j+160<=raw.length;j+=160){
      let sum=0;
      for(let k=j;k<j+160;k+=2)sum+=raw.readInt16LE(k)**2;
      if(Math.sqrt(sum/80)<220){if(quiet===null)quiet=j/16000;}
      else if(quiet!==null){
        const end=j/16000;
        if(end-quiet>=.09)pauses.push((end+quiet)/2);
        quiet=null;
      }
    }
    let last=0,words=0,pending="";
    sentences.forEach((s,j)=>{
      words+=s.split(/\s+/).length;pending+=(pending?" ":"")+s;
      const target=length*words/total;
      const nearest=pauses.filter(t=>t-last>=.85&&length-t>=.8&&Math.abs(t-target)<.95)
        .sort((a,b)=>Math.abs(a-target)-Math.abs(b-target))[0];
      const end=j===sentences.length-1 ? length : nearest;
      if(end===undefined)return;
      cues.push(`${stamp(offset+last)} --> ${stamp(offset+end)}\n${pending}`);
      last=end;pending="";
    });
  });
  return `WEBVTT\n\n${cues.join("\n\n")}\n`;
}
