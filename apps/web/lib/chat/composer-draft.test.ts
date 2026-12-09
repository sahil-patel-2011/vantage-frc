import { expect, it } from "vitest";
import { composerStore, forgetDeletedAccountDrafts } from "./composer-draft";

it("keeps a prompt out of other accounts, teams and conversations, including retry IDs", () => {
  const data = new Map<string,string>();
  const storage = { getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>{data.set(k,v);},removeItem:(k:string)=>{data.delete(k);} };
  const a=composerStore("scout","team",storage);
  a.save("private","Draft"); a.select("private");
  const retry=a.turn("private","Draft");
  const restored=composerStore("scout","team",storage);
  expect(restored.read(restored.last()!)).toBe("Draft");
  expect(restored.turn("private","Draft")).toBe(retry);
  expect(restored.read("team")).toBeNull();
  for (const [user,org] of [["other","team"],["scout","other"]]) expect(composerStore(user!,org!,storage).read("private")).toBeNull();
  a.save("private","Keep typing");
  const newer=a.turn("private","Keep typing");
  expect(a.turn("private","Draft")).not.toBe(newer);
  expect(a.turn("private","Keep typing")).toBe(newer);
  a.save("private","");
  expect(restored.read("private")).toBeNull();
});

it("account deletion removes only that person's draft and retry keys across teams",()=>{
  const rows=new Map<string,string>();
  const store:Storage={get length(){return rows.size;},key:i=>[...rows.keys()][i]??null,getItem:k=>rows.get(k)??null,
    setItem:(k,v)=>void rows.set(k,v),removeItem:k=>void rows.delete(k),clear:()=>rows.clear()};
  for(const [id,org] of [["a","one"],["a","two"],["ab","one"]] as const){
    const c=composerStore(id,org,store);c.save("new:private","kept");c.creation("new:private");c.select("new:private");}
  forgetDeletedAccountDrafts("a",store);
  expect([...rows.keys()].every(k=>k.startsWith("vantage.chat.v1:ab:"))).toBe(true);
  expect(composerStore("ab","one",store).read("new:private")).toBe("kept");
});
