import { pbkdf2Sync, randomUUID } from "node:crypto";

/** NetworkManager accepts SSID byte arrays. No user text is interpolated into a command or a keyfile directive. */
export function piNetworkProfile(ssid:unknown, password:unknown, open:unknown, id=randomUUID()) {
  if(typeof ssid!=="string" || !ssid.trim() || /[\r\n\0]/.test(ssid) || Buffer.byteLength(ssid)>32) throw new Error("Enter a Wi-Fi name of 1–32 bytes.");
  if (typeof open!=="boolean" || typeof password!=="string" || (open && password!=="")) throw new Error("Check the network security setting.");
  if(!open && !/^[\x20-\x7e]{8,63}$/.test(password) && !/^[0-9a-f]{64}$/i.test(password)) throw new Error("WPA2 passwords use 8–63 printable characters or a 64-digit hexadecimal key.");
  const key=open?null:/^[0-9a-f]{64}$/i.test(password)?password:pbkdf2Sync(password,ssid,4096,32,"sha1").toString("hex");
  return ["[connection]","id=Vantage pit Wi-Fi",`uuid=${id}`,"type=wifi","autoconnect=true","","[wifi]","mode=infrastructure",
    `ssid=${[...Buffer.from(ssid)].join(";")};`,...(key?["","[wifi-security]","key-mgmt=wpa-psk",`psk=${key}`]:[]),
    "","[ipv4]","method=auto","","[ipv6]","method=auto",""].join("\n");
}
