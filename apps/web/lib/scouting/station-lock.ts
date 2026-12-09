/** Both a lease opening and a sync adopting an earlier report must check committed evidence
 * for the same robot. Different teams / matches do not block each other. */
export function lockStation(client: { query(sql: string, params: unknown[]): Promise<unknown> },
  orgId: string, eventKey: string, matchKey: string, teamKey: string) {
  return client.query("SELECT pg_advisory_xact_lock(hashtextextended($1::text,0))",
    [JSON.stringify(["station", orgId.toLowerCase(), eventKey, matchKey, teamKey.toLowerCase()])]);
}
