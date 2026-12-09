import { scoutingQualityHref, type QualityQuery } from "./quality-navigation";

/** A hub already spends `tab` on the workbench. Older links can supply a second tab. */
export function scoutEntryLink(params: Pick<URLSearchParams,"get"|"getAll"|"keys">, orgId: string) {
  const task = [params.get("scoutTab"), ...params.getAll("tab")].find((v) =>
    v === "match" || v === "pit" || v === "conflicts" || v === "handoff" || v === "trust" || v === "impact");
  if (task === "trust" || task === "impact") {
    const query: QualityQuery = {};
    for (const key of params.keys()) query[key] = params.getAll(key);
    query.orgId = orgId;
    if (task === "impact") query.section = "impact";
    return { qualityHref: scoutingQualityHref(query) } as const;
  }
  const matchKey = params.get("matchKey"), teamKey = params.get("teamKey");
  return { matchKey, teamKey, task: params.get("handoff") || params.get("code") ? "handoff" : task ?? (matchKey ? "match" : null) } as const;
}
