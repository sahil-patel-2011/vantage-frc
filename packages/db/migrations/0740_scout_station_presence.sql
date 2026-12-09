-- A report and a lineup assignment are durable records. Neither shows who has a
-- robot open right now. These short-lived leases never contribute to report totals.
CREATE TABLE IF NOT EXISTS scout_station_presence (
  org_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lease_id uuid NOT NULL,
  event_key text NOT NULL,
  match_key text NOT NULL REFERENCES matches_ref(match_key) ON DELETE CASCADE,
  team_key text NOT NULL,
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (org_id, user_id, lease_id)
);
CREATE INDEX IF NOT EXISTS scout_station_presence_event_idx
  ON scout_station_presence (org_id, event_key, expires_at);
ALTER TABLE scout_station_presence ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS scout_station_read ON scout_station_presence;
CREATE POLICY scout_station_read ON scout_station_presence FOR SELECT TO vantage_app
  USING (is_org_member(org_id));
DROP POLICY IF EXISTS scout_station_own ON scout_station_presence;
CREATE POLICY scout_station_own ON scout_station_presence FOR ALL TO vantage_app
  USING (is_org_member(org_id) AND user_id = current_app_user_id())
  WITH CHECK (is_org_member(org_id) AND user_id = current_app_user_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON scout_station_presence TO vantage_app, vantage_worker;
SELECT install_view_only_guards();
