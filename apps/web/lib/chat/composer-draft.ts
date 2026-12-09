/** Device-only. Nothing typed here is sent to a model or copied into team memory. */
export function forgetDeletedAccountDrafts(userId:string,storage:Storage) {
  const prefix=`vantage.chat.v1:${encodeURIComponent(userId)}:`;
  for(let i=storage.length-1;i>=0;i--){const key=storage.key(i);if(key?.startsWith(prefix))storage.removeItem(key);}
}
export function composerStore(userId: string, orgId: string, storage: Pick<Storage, "getItem" | "setItem" | "removeItem">) {
  const prefix = `vantage.chat.v1:${encodeURIComponent(userId)}:${encodeURIComponent(orgId)}:`;
  const read = (key: string) => { try { return storage.getItem(prefix + key); } catch { return null; } };
  function write(key: string, value: string) {
    try { if (value) storage.setItem(prefix + key, value); else storage.removeItem(prefix + key); return true; }
    catch { return false; }
  }
  return {
    userId, orgId, read: (slot: string) => read(`draft:${slot}`),
    save(slot: string, text: string) {
      if (read(`draft:${slot}`) !== text) write(`turn:${slot}`, "");
      if (!text) write(`create:${slot}`, "");
      return write(`draft:${slot}`, text);
    },
    creation(slot: string) {
      const saved = read(`create:${slot}`);
      if (saved && /^[0-9a-f-]{36}$/i.test(saved)) return saved;
      const id = crypto.randomUUID(); write(`create:${slot}`, id); return id;
    },
    turn(slot: string, text: string) {
      if (read(`draft:${slot}`) !== text) return crypto.randomUUID();
      const saved = read(`turn:${slot}`);
      if (saved && /^[0-9a-f-]{36}$/i.test(saved)) return saved;
      const id = crypto.randomUUID(); write(`turn:${slot}`, id); return id;
    },
    last: () => read("last"), select: (slot: string) => write("last", slot),
  };
}
