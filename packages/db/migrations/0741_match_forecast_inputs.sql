-- One point-in-time reference feed for Home, Pit TV and the score-note route.
-- Private observations never enter the TV feed. No tables or scheduled jobs.
CREATE FUNCTION match_forecast_inputs(target_key text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog, public AS $$
  WITH target AS (
    SELECT m.*, e.year, e.start_date,
           CASE WHEN m.actual_time IS NOT NULL THEN least(now(), m.actual_time)
             WHEN public.match_still_ahead(m) THEN now()
             ELSE coalesce(m.predicted_time, m.event_time) END AS cutoff
    FROM public.matches_ref m JOIN public.events_ref e USING (event_key)
    WHERE m.match_key = target_key
  ), played AS (
    SELECT m.match_key AS "matchKey",
           row_number() OVER (ORDER BY coalesce(m.post_result_time,m.synced_at),m.match_key) AS "matchNumber",
           m.red_alliance AS "redAlliance", m.blue_alliance AS "blueAlliance", m.score_breakdown AS "scoreBreakdown"
    FROM target t JOIN public.matches_ref m ON m.event_key=t.event_key
    WHERE m.match_key<>t.match_key AND m.synced_at<t.cutoff
      AND coalesce(m.post_result_time,m.synced_at)<t.cutoff
      AND (m.red_alliance->>'score')::numeric >= 0 AND (m.blue_alliance->>'score')::numeric >= 0
  ), priors AS (
    SELECT DISTINCT ON (p.event_key,p.team_key) p.event_key AS event,p.team_key AS team,p.opr,
           (coalesce(p.wins,0)+coalesce(p.losses,0)+coalesce(p.ties,0)) AS matches
    FROM target t JOIN public.events_ref e ON e.year=t.year AND e.end_date<t.start_date
    JOIN public.team_event_metrics p ON p.event_key=e.event_key
    WHERE p.opr IS NOT NULL AND p.synced_at<t.cutoff AND
      (coalesce(t.red_alliance->'teamKeys',t.red_alliance->'team_keys','[]'::jsonb) ? p.team_key OR
       coalesce(t.blue_alliance->'teamKeys',t.blue_alliance->'team_keys','[]'::jsonb) ? p.team_key)
    ORDER BY p.event_key,p.team_key,p.synced_at DESC,p.source
  )
  SELECT jsonb_build_object('matchKey',t.match_key,'eventKey',t.event_key,'season',t.year,'startDate',t.start_date,
    'level',t.comp_level,'red',t.red_alliance,'blue',t.blue_alliance,
    'played',coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY p."matchNumber") FROM played p),'[]'::jsonb),
    'priors',coalesce((SELECT jsonb_agg(to_jsonb(p)) FROM priors p WHERE p.matches>0),'[]'::jsonb))
  FROM target t
$$;
REVOKE ALL ON FUNCTION match_forecast_inputs(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION match_forecast_inputs(text) TO vantage_app;

CREATE FUNCTION get_display_score_inputs(raw_token text, target_key text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT public.match_forecast_inputs(m.match_key)
  FROM public.display_tokens d JOIN public.org_active_context c ON c.org_id=d.org_id
  JOIN public.matches_ref m ON m.event_key=c.active_event_key AND m.match_key=target_key
  WHERE d.token_hash=encode(public.digest(raw_token,'sha256'),'hex')
    AND d.revoked_at IS NULL AND (d.expires_at IS NULL OR d.expires_at>now())
$$;
REVOKE ALL ON FUNCTION get_display_score_inputs(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION get_display_score_inputs(text,text) TO vantage_display,vantage_app;

-- Reuse the board token gate; only stream boards need a second clock.
CREATE FUNCTION get_display_wall_snapshot(raw_token text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE snap jsonb; source jsonb;
BEGIN
  snap := public.get_display_snapshot(raw_token);
  IF snap->'board'->'widgets' @> '[{"type":"pit_stream"}]'::jsonb THEN
    SELECT jsonb_build_object('live',n.live,'syncedAt',n.synced_at) INTO source
    FROM public.nexus_event_snapshots n WHERE n.event_key=snap->'activeEvent'->>'eventKey';
    RETURN snap || jsonb_build_object('queueSource', source);
  END IF;
  RETURN snap;
END;
$$;
REVOKE ALL ON FUNCTION get_display_wall_snapshot(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION get_display_wall_snapshot(text) TO vantage_display,vantage_app;
