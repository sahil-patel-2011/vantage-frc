import { it,expect } from "vitest";
import { piNetworkProfile } from "../src/pi-network";
it("exports only a NetworkManager profile, with the correct WPA2 key and byte-encoded SSID",()=>{
  const file=piNetworkProfile("IEEE","password",false);
  expect(file).toContain("ssid=73;69;69;69;");
  expect(file).toContain("psk=f42c6fc52df0ebef9ebb4b90b38a5f902e83fe1b135a70e23aed762e9710a12e");
  expect(file).not.toContain("password");
  expect(piNetworkProfile("évent","",true)).not.toContain("wifi-security");
  expect(()=>piNetworkProfile("x\n[connection]","12345678",false)).toThrow();
  expect(()=>piNetworkProfile("x","short",false)).toThrow();
});
