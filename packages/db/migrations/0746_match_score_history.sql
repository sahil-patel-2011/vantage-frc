-- Public, reference-only forecasts come from the existing reference sync. Team
-- calls (including optional AI adjustments) stay separate and never enter that pool.
CREATE TABLE public.reference_score_calls (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  match_key text NOT NULL REFERENCES public.matches_ref(match_key) ON DELETE CASCADE,
  model text NOT NULL, red integer NOT NULL CHECK(red>=0), blue integer NOT NULL CHECK(blue>=0),
  p_red double precision NOT NULL CHECK(p_red BETWEEN 0 AND 1), evidence jsonb NOT NULL,
  signature text NOT NULL, called_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(match_key,model,signature)
);
ALTER TABLE public.reference_score_calls ENABLE ROW LEVEL SECURITY;
CREATE POLICY reference_score_read ON public.reference_score_calls FOR SELECT TO vantage_app USING(public.current_app_user_id() IS NOT NULL);
CREATE POLICY reference_score_worker ON public.reference_score_calls TO vantage_worker USING(true) WITH CHECK(true);
GRANT SELECT ON public.reference_score_calls TO vantage_app;
GRANT SELECT,INSERT ON public.reference_score_calls TO vantage_worker;
GRANT USAGE ON SEQUENCE public.reference_score_calls_id_seq TO vantage_worker;
GRANT EXECUTE ON FUNCTION public.match_forecast_inputs(text) TO vantage_worker;

CREATE TABLE public.team_score_calls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  match_key text NOT NULL REFERENCES public.matches_ref(match_key) ON DELETE CASCADE,
  model text NOT NULL, red integer NOT NULL CHECK(red>=0), blue integer NOT NULL CHECK(blue>=0),
  p_red double precision NOT NULL CHECK(p_red BETWEEN 0 AND 1), evidence jsonb NOT NULL,
  signature text NOT NULL, called_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(org_id,match_key,model,signature)
);
CREATE INDEX team_score_history ON public.team_score_calls(org_id,called_at DESC);
ALTER TABLE public.team_score_calls ENABLE ROW LEVEL SECURITY;
CREATE POLICY team_score_read ON public.team_score_calls FOR SELECT TO vantage_app USING(public.is_org_member(org_id));
CREATE POLICY team_score_record ON public.team_score_calls FOR INSERT TO vantage_app WITH CHECK(org_id=public.current_app_org_id()
  AND public.has_org_role(org_id,ARRAY['owner','admin','scout']::public.org_role[]));
GRANT SELECT ON public.team_score_calls TO vantage_app;
GRANT INSERT(org_id,match_key,model,red,blue,p_red,evidence,signature) ON public.team_score_calls TO vantage_app;
GRANT SELECT,INSERT ON public.team_score_calls TO vantage_worker;
SELECT public.install_view_only_guards();

-- Persist each call's assessment as official scores arrive. Subsequent official
-- corrections update the assessment, never the prediction, evidence or time of call.
ALTER TABLE public.team_score_calls ADD COLUMN actual_red integer, ADD COLUMN actual_blue integer,
  ADD COLUMN winner text, ADD COLUMN actual_time timestamptz,
  ADD COLUMN exact_score boolean GENERATED ALWAYS AS (CASE WHEN actual_time IS NOT NULL THEN red=actual_red AND blue=actual_blue END) STORED,
  ADD COLUMN winner_correct boolean GENERATED ALWAYS AS (CASE WHEN actual_time IS NOT NULL AND winner IN('red','blue') AND p_red<>0.5 THEN (p_red>0.5)=(winner='red') END) STORED;
ALTER TABLE public.reference_score_calls ADD COLUMN actual_red integer, ADD COLUMN actual_blue integer,
  ADD COLUMN winner text, ADD COLUMN actual_time timestamptz,
  ADD COLUMN exact_score boolean GENERATED ALWAYS AS (CASE WHEN actual_time IS NOT NULL THEN red=actual_red AND blue=actual_blue END) STORED,
  ADD COLUMN winner_correct boolean GENERATED ALWAYS AS (CASE WHEN actual_time IS NOT NULL AND winner IN('red','blue') AND p_red<>0.5 THEN (p_red>0.5)=(winner='red') END) STORED;
CREATE INDEX team_score_grading_match ON public.team_score_calls(match_key);
CREATE INDEX reference_score_graded_start ON public.reference_score_calls(actual_time DESC) WHERE actual_time IS NOT NULL;
CREATE FUNCTION public.grade_saved_score_calls() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE r integer:=(NEW.red_alliance->>'score')::int; b integer:=(NEW.blue_alliance->>'score')::int;
  start_time timestamptz:=NEW.actual_time; red_teams jsonb; blue_teams jsonb;
BEGIN
  IF NEW.placeholder THEN RETURN NEW; END IF;
  IF TG_OP='UPDATE' AND (OLD.red_alliance,OLD.blue_alliance,OLD.winning_alliance,OLD.actual_time) IS NOT DISTINCT FROM
    (NEW.red_alliance,NEW.blue_alliance,NEW.winning_alliance,NEW.actual_time) THEN RETURN NEW; END IF;
  IF r IS NULL OR r<0 OR b IS NULL OR b<0 THEN start_time:=NULL; END IF;
  red_teams:=coalesce(NEW.red_alliance->'teamKeys',NEW.red_alliance->'team_keys','[]'::jsonb);
  blue_teams:=coalesce(NEW.blue_alliance->'teamKeys',NEW.blue_alliance->'team_keys','[]'::jsonb);
  UPDATE public.reference_score_calls c SET actual_red=r,actual_blue=b,winner=NEW.winning_alliance,
    actual_time=CASE WHEN c.called_at<start_time AND red_teams @> (c.evidence->'redTeams') AND blue_teams @> (c.evidence->'blueTeams') THEN start_time END
    WHERE c.match_key=NEW.match_key;
  UPDATE public.team_score_calls c SET actual_red=r,actual_blue=b,winner=NEW.winning_alliance,
    actual_time=CASE WHEN c.called_at<start_time AND red_teams @> (c.evidence->'redTeams') AND blue_teams @> (c.evidence->'blueTeams') THEN start_time END
    WHERE c.match_key=NEW.match_key;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.grade_saved_score_calls() FROM PUBLIC;
CREATE TRIGGER grade_saved_score_calls AFTER UPDATE OF red_alliance,blue_alliance,winning_alliance,actual_time ON public.matches_ref
  FOR EACH ROW EXECUTE FUNCTION public.grade_saved_score_calls();

-- A score may arrive late or be corrected. Grade the *last genuine pre-start*
-- snapshot per match/model. Never count clicks, replays or post-start forecasts.
CREATE VIEW public.graded_team_score_calls WITH (security_invoker=true) AS
  SELECT DISTINCT ON(c.org_id,c.match_key,c.model) c.*,m.event_key
  FROM public.team_score_calls c JOIN public.matches_ref m ON m.match_key=c.match_key
  WHERE c.actual_time IS NOT NULL
  ORDER BY c.org_id,c.match_key,c.model,c.called_at DESC,c.id DESC;
CREATE VIEW public.graded_reference_score_calls WITH (security_invoker=true) AS
  SELECT DISTINCT ON(c.match_key,c.model) c.*,m.event_key
  FROM public.reference_score_calls c JOIN public.matches_ref m ON m.match_key=c.match_key
  WHERE c.actual_time IS NOT NULL
  ORDER BY c.match_key,c.model,c.called_at DESC,c.id DESC;
GRANT SELECT ON public.graded_team_score_calls,public.graded_reference_score_calls TO vantage_app,vantage_worker;

-- Compute past-match feedback once per active event on the existing worker. A Pi
-- polling every 30 seconds never walks an entire season's scoring history.
CREATE TABLE public.reference_score_feedback (
  event_key text PRIMARY KEY REFERENCES public.events_ref(event_key) ON DELETE CASCADE,
  captured_at timestamptz NOT NULL, summary jsonb NOT NULL
);
ALTER TABLE public.reference_score_feedback ENABLE ROW LEVEL SECURITY;
CREATE POLICY score_feedback_read ON public.reference_score_feedback FOR SELECT TO vantage_app USING(public.current_app_user_id() IS NOT NULL);
CREATE POLICY score_feedback_worker ON public.reference_score_feedback TO vantage_worker USING(true) WITH CHECK(true);
GRANT SELECT ON public.reference_score_feedback TO vantage_app;
GRANT SELECT,INSERT,UPDATE ON public.reference_score_feedback TO vantage_worker;
CREATE FUNCTION public.score_feedback_for_event(target_event text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,public AS $$
  WITH target AS (
    SELECT e.year,e.start_date,now() AS cutoff FROM public.events_ref e WHERE e.event_key=target_event
  )
  SELECT jsonb_build_object('feedback',coalesce((
    SELECT jsonb_agg(jsonb_build_object('model',h.model,'red',h.evidence#>'{baseline,red}','blue',h.evidence#>'{baseline,blue}',
      'pRed',h.evidence#>'{baseline,pRed}','actualRed',h.actual_red,'actualBlue',h.actual_blue,'winner',h.winner) ORDER BY h.actual_time,h.match_key)
    FROM (
      SELECT g.* FROM public.graded_reference_score_calls g JOIN public.matches_ref m USING(match_key)
      JOIN public.events_ref e ON e.event_key=m.event_key
      WHERE e.year=t.year AND g.actual_time<t.cutoff AND m.synced_at<t.cutoff
        AND coalesce(m.post_result_time,m.synced_at)<t.cutoff AND g.evidence ? 'baseline'
      ORDER BY g.actual_time DESC,g.match_key DESC LIMIT 160
    ) h
  ),'[]'::jsonb),'trials',coalesce((
    SELECT jsonb_agg(to_jsonb(trial)) FROM (
      SELECT g.model,count(DISTINCT g.event_key)::int AS events,count(*)::int AS matches,
        count(*) FILTER(WHERE g.winner IN('red','blue'))::int AS decided,
        avg((abs(g.actual_red-v.br)+abs(g.actual_blue-v.bb)-abs(g.actual_red-v.cr)-abs(g.actual_blue-v.cb))/2.0) AS "scoreGain",
        avg(power(v.bp-(g.winner='red')::int,2)-power(v.cp-(g.winner='red')::int,2)) FILTER(WHERE g.winner IN('red','blue')) AS "oddsGain"
      FROM public.graded_reference_score_calls g JOIN public.events_ref e ON e.event_key=g.event_key
      JOIN public.matches_ref m ON m.match_key=g.match_key
      CROSS JOIN LATERAL (SELECT (g.evidence#>>'{baseline,red}')::float8 br,(g.evidence#>>'{baseline,blue}')::float8 bb,
          (g.evidence#>>'{baseline,pRed}')::float8 bp,(g.evidence#>>'{calibration,candidate,red}')::float8 cr,
          (g.evidence#>>'{calibration,candidate,blue}')::float8 cb,(g.evidence#>>'{calibration,candidate,pRed}')::float8 cp) v
      WHERE e.year=t.year AND e.end_date<t.start_date AND g.actual_time<t.cutoff AND m.synced_at<t.cutoff
        AND coalesce(m.post_result_time,m.synced_at)<t.cutoff AND v.cp IS NOT NULL AND v.cr IS NOT NULL AND v.cb IS NOT NULL
      GROUP BY g.model
    ) trial
  ),'[]'::jsonb)) FROM target t
$$;
REVOKE ALL ON FUNCTION public.score_feedback_for_event(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.score_feedback_for_event(text) TO vantage_worker;
CREATE FUNCTION public.calibrated_match_inputs(target_key text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,public AS $$
  SELECT public.match_forecast_inputs(target_key) || coalesce(f.summary,'{}'::jsonb)
  FROM public.matches_ref m LEFT JOIN public.reference_score_feedback f ON f.event_key=m.event_key
    AND f.captured_at<coalesce(m.actual_time,m.predicted_time,m.event_time,now())
  WHERE m.match_key=target_key
$$;
REVOKE ALL ON FUNCTION public.calibrated_match_inputs(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.calibrated_match_inputs(text) TO vantage_worker,vantage_app;
CREATE OR REPLACE FUNCTION public.get_display_score_inputs(raw_token text,target_key text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
  SELECT public.calibrated_match_inputs(m.match_key)
  FROM public.display_tokens d JOIN public.org_active_context c ON c.org_id=d.org_id
  JOIN public.matches_ref m ON m.event_key=c.active_event_key AND m.match_key=target_key
  WHERE d.token_hash=encode(public.digest(raw_token,'sha256'),'hex')
    AND d.revoked_at IS NULL AND (d.expires_at IS NULL OR d.expires_at>now())
$$;
