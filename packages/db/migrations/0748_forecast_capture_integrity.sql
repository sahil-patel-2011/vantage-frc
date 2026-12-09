-- Scouts may introduce an unknown match for a report, never a public result.
CREATE POLICY scouting_stubs_have_no_result ON public.matches_ref AS RESTRICTIVE FOR INSERT TO vantage_app
  WITH CHECK (placeholder AND actual_time IS NULL AND post_result_time IS NULL AND event_time IS NULL AND predicted_time IS NULL
    AND winning_alliance IS NULL AND score_breakdown IS NULL AND red_alliance='{"teamKeys":[]}'::jsonb AND blue_alliance='{"teamKeys":[]}'::jsonb);

-- Serialize the short recording transaction with official updates to THIS match.
-- Comparing only with the previous call preserves a real A→B→A change while
-- repeated Home renders remain cheap. Do not grant the request role lock rights on matches_ref.
ALTER TABLE public.reference_score_calls DROP CONSTRAINT reference_score_calls_match_key_model_signature_key;
ALTER TABLE public.team_score_calls DROP CONSTRAINT team_score_calls_org_id_match_key_model_signature_key;
CREATE INDEX reference_score_last_call ON public.reference_score_calls(match_key,model,called_at DESC,id DESC);
CREATE INDEX team_score_last_call ON public.team_score_calls(org_id,match_key,model,called_at DESC,id DESC);
CREATE FUNCTION public.capture_changed_prematch_score() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE previous text; scope text; m public.matches_ref%ROWTYPE;
BEGIN
  SELECT * INTO m FROM public.matches_ref WHERE match_key=NEW.match_key FOR SHARE;
  IF NOT FOUND OR m.placeholder OR m.actual_time IS NOT NULL OR m.post_result_time IS NOT NULL OR m.winning_alliance IS NOT NULL
    OR coalesce((m.red_alliance->>'score')::int,-1)>=0 OR coalesce((m.blue_alliance->>'score')::int,-1)>=0 THEN RETURN NULL; END IF;
  IF TG_TABLE_NAME='team_score_calls' THEN
    scope:=NEW.org_id::text;
  ELSE scope:='public'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(scope||':'||NEW.match_key||':'||NEW.model,0));
  IF TG_TABLE_NAME='team_score_calls' THEN
    SELECT signature INTO previous FROM public.team_score_calls WHERE org_id=NEW.org_id AND match_key=NEW.match_key AND model=NEW.model ORDER BY called_at DESC,id DESC LIMIT 1;
  ELSE
    SELECT signature INTO previous FROM public.reference_score_calls WHERE match_key=NEW.match_key AND model=NEW.model ORDER BY called_at DESC,id DESC LIMIT 1;
  END IF;
  IF previous=NEW.signature THEN RETURN NULL; END IF;
  NEW.called_at:=clock_timestamp();
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.capture_changed_prematch_score() FROM PUBLIC;
CREATE TRIGGER capture_changed_prematch_score BEFORE INSERT ON public.reference_score_calls FOR EACH ROW EXECUTE FUNCTION public.capture_changed_prematch_score();
CREATE TRIGGER capture_changed_prematch_score BEFORE INSERT ON public.team_score_calls FOR EACH ROW EXECUTE FUNCTION public.capture_changed_prematch_score();

CREATE OR REPLACE FUNCTION public.match_still_ahead(m public.matches_ref) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
  SELECT NOT(m.winning_alliance IS NOT NULL OR m.post_result_time IS NOT NULL OR m.actual_time IS NOT NULL
    OR coalesce(m.predicted_time,m.event_time)<=now()-interval '3 hours'
    OR (m.comp_level='qm' AND EXISTS(SELECT 1 FROM public.matches_ref later WHERE NOT later.placeholder AND later.event_key=m.event_key
      AND later.comp_level='qm' AND later.match_number>m.match_number AND (later.winning_alliance IS NOT NULL OR later.post_result_time IS NOT NULL OR later.actual_time IS NOT NULL))))
$$;
CREATE OR REPLACE FUNCTION public.match_forecast_inputs(target_key text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,public AS $$
  WITH target AS MATERIALIZED (
    SELECT m.*,e.year,e.start_date,CASE WHEN m.actual_time IS NOT NULL THEN least(now(),m.actual_time)
      WHEN public.match_still_ahead(m) THEN now() ELSE coalesce(m.predicted_time,m.event_time) END AS cutoff
    FROM public.matches_ref m JOIN public.events_ref e USING(event_key) WHERE m.match_key=target_key AND NOT m.placeholder
  ), official AS MATERIALIZED (
    SELECT m.* FROM target t JOIN public.matches_ref m ON m.event_key=t.event_key
    WHERE NOT m.placeholder AND m.match_key<>t.match_key AND m.synced_at<t.cutoff AND coalesce(m.post_result_time,m.synced_at)<t.cutoff
  ), played AS (
    SELECT match_key AS "matchKey",row_number() OVER(ORDER BY coalesce(post_result_time,synced_at),match_key) AS "matchNumber",
      red_alliance AS "redAlliance",blue_alliance AS "blueAlliance",score_breakdown AS "scoreBreakdown" FROM official
    WHERE (red_alliance->>'score')::numeric>=0 AND (blue_alliance->>'score')::numeric>=0
  ), priors AS (
    SELECT DISTINCT ON(p.event_key,p.team_key) p.event_key AS event,p.team_key AS team,p.opr,
      coalesce(p.wins,0)+coalesce(p.losses,0)+coalesce(p.ties,0) AS matches
    FROM target t JOIN public.events_ref e ON e.year=t.year AND e.end_date<t.start_date
    JOIN public.team_event_metrics p ON p.event_key=e.event_key
    WHERE p.opr IS NOT NULL AND p.synced_at<t.cutoff AND
      (coalesce(t.red_alliance->'teamKeys',t.red_alliance->'team_keys') ? p.team_key OR coalesce(t.blue_alliance->'teamKeys',t.blue_alliance->'team_keys') ? p.team_key)
    ORDER BY p.event_key,p.team_key,p.synced_at DESC,p.source
  )
  SELECT jsonb_build_object('matchKey',t.match_key,'eventKey',t.event_key,'season',t.year,'startDate',t.start_date,
    'level',t.comp_level,'red',t.red_alliance,'blue',t.blue_alliance,
    'played',coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY p."matchNumber") FROM played p),'[]'::jsonb),
    'priors',coalesce((SELECT jsonb_agg(to_jsonb(p)) FROM priors p WHERE p.matches>0),'[]'::jsonb)) FROM target t
$$;
CREATE OR REPLACE FUNCTION public.calibrated_match_inputs(target_key text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,public AS $$
  SELECT public.match_forecast_inputs(target_key) || coalesce(f.summary,'{}'::jsonb)
  FROM public.matches_ref m LEFT JOIN public.reference_score_feedback f ON f.event_key=m.event_key AND f.captured_at<
    CASE WHEN m.actual_time IS NOT NULL THEN least(now(),m.actual_time) WHEN public.match_still_ahead(m) THEN now() ELSE coalesce(m.predicted_time,m.event_time) END
  WHERE m.match_key=target_key AND NOT m.placeholder
$$;
