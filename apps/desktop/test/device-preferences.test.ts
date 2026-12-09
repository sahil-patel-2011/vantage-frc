import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect,it } from "vitest";
import { deviceDefaults,readDevicePreferences,saveDevicePreferences } from "../src/device-preferences";

it("remembers a finished setup and GPU opt-out on relaunch and recovers from malformed old files",()=>{
  const dir=mkdtempSync(join(tmpdir(),"vantage-device-"));
  try {
    expect(readDevicePreferences(dir)).toEqual(deviceDefaults);
    const prefs={theme:"dark",acceleration:false,setupDone:true} as const;
    saveDevicePreferences(dir,prefs);expect(readDevicePreferences(dir)).toEqual(prefs);
    writeFileSync(join(dir,"device-preferences.json"),"null");expect(readDevicePreferences(dir)).toEqual(deviceDefaults);
  }finally{rmSync(dir,{recursive:true,force:true});}
});
