-- Preserve earlier teams' effective network choice (0706); new teams start private.
INSERT INTO public.org_scouting_sharing(org_id,enabled) SELECT id,true FROM public.organizations ON CONFLICT DO NOTHING;
ALTER TABLE public.org_scouting_sharing ALTER COLUMN enabled SET DEFAULT false,
  ADD COLUMN audience text NOT NULL DEFAULT 'network' CHECK(audience IN ('network','team')),
  ADD COLUMN include_pit boolean NOT NULL DEFAULT false,
  ADD COLUMN recipient_org_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL;

CREATE FUNCTION public.scout_audience_settings(source_org uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE choice jsonb;
BEGIN
  IF public.current_app_user_id() IS NULL OR NOT(public.is_platform_admin() OR public.is_org_member(source_org)) THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
  SELECT jsonb_build_object('audience',CASE WHEN NOT p.enabled THEN 'private' ELSE p.audience END,
     'recipientNumber',o.team_number,'enabled',p.enabled,'includePit',p.include_pit)
    INTO choice FROM public.org_scouting_sharing p LEFT JOIN public.organizations o ON o.id=p.recipient_org_id WHERE p.org_id=source_org;
  RETURN coalesce(choice,'{"audience":"private","enabled":false}'::jsonb) ||
    jsonb_build_object('canManage',public.is_platform_admin() OR (NOT public.is_org_viewer(source_org) AND public.has_org_capability(source_org,'manage_scouting'::public.org_capability)));
END $$;
CREATE FUNCTION public.set_scout_audience(source_org uuid,choice text,recipient_number integer,share_pit boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE actor uuid:=public.current_app_user_id(); recipient uuid;
BEGIN
  IF actor IS NULL OR NOT (public.is_platform_admin() OR (NOT public.is_org_viewer(source_org) AND public.has_org_capability(source_org,'manage_scouting'::public.org_capability)))
    THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
  IF choice IS NULL OR choice NOT IN ('private','team','network') THEN RAISE EXCEPTION 'Choose an audience'; END IF;
  IF choice='team' THEN
    SELECT id INTO recipient FROM public.organizations WHERE team_number=recipient_number;
    IF recipient IS NULL OR recipient=source_org THEN RAISE EXCEPTION 'Choose another registered FRC team' USING ERRCODE='22023'; END IF;
  END IF;
  INSERT INTO public.org_scouting_sharing(org_id,enabled,audience,recipient_org_id,updated_by,include_pit)
    VALUES(source_org,choice<>'private',CASE WHEN choice='team' THEN 'team' ELSE 'network' END,recipient,actor,choice<>'private' AND share_pit IS TRUE)
    ON CONFLICT(org_id) DO UPDATE SET enabled=excluded.enabled,audience=excluded.audience,recipient_org_id=excluded.recipient_org_id,
      updated_by=actor,updated_at=now(),include_pit=excluded.include_pit;
  IF public.is_platform_admin() THEN
    INSERT INTO public.admin_actions(actor_user_id,action,target_org_id,payload) VALUES(actor,'scouting.audience',source_org,jsonb_build_object('audience',choice,'recipient',recipient));
  END IF;
  RETURN public.scout_audience_settings(source_org);
END $$;
REVOKE ALL ON FUNCTION public.scout_audience_settings(uuid),public.set_scout_audience(uuid,text,integer,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.scout_audience_settings(uuid),public.set_scout_audience(uuid,text,integer,boolean) TO vantage_app;

CREATE OR REPLACE FUNCTION public.get_shared_scout_observations(viewer_org uuid, robot text, event text)
RETURNS TABLE(source_org_id uuid, source_team_number integer, schema_id uuid, schema_version integer,
  match_key text,event_key text,confidence text,payload jsonb,fields jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  IF NOT public.is_org_member(viewer_org) THEN RAISE EXCEPTION 'Organization access denied' USING ERRCODE='42501'; END IF;
  IF robot IS NULL OR robot !~ '^frc[0-9]+[a-z]?$' OR event IS NULL OR length(event)>80 THEN RAISE EXCEPTION 'A robot and event are required' USING ERRCODE='22023'; END IF;
  RETURN QUERY SELECT e.org_id,o.team_number,s.id,s.version,e.match_key,e.event_key,e.confidence::text,projected.value,
    (SELECT coalesce(jsonb_agg(jsonb_build_object('key',f->>'key','label',f->>'label','type',f->>'type','config',
       jsonb_strip_nulls(jsonb_build_object('placementObservation',CASE WHEN f->>'type'='counter' AND f#>'{config,requireObservation}'='true'::jsonb AND
         (f->>'key',f#>>'{config,placementObservation}') IN (('placements_made','made'),('placements_missed','missed')) THEN f#>'{config,placementObservation}' END,
                          'gridCols',CASE WHEN jsonb_typeof(f#>'{config,gridCols}')='number' THEN f#>'{config,gridCols}' END,
                          'gridRows',CASE WHEN jsonb_typeof(f#>'{config,gridRows}')='number' THEN f#>'{config,gridRows}' END)))),'[]'::jsonb)
      FROM jsonb_array_elements(s.schema->'fields') f WHERE projected.value ? (f->>'key'))
    FROM public.match_scout_entries e JOIN public.organizations o ON o.id=e.org_id
    JOIN public.scout_schemas s ON s.id=e.schema_id AND s.org_id=e.org_id
    JOIN public.org_scouting_sharing p ON p.org_id=e.org_id AND p.enabled AND (p.audience='network' OR p.recipient_org_id=viewer_org)
    CROSS JOIN LATERAL (SELECT public.shared_scout_payload(e.payload,s.schema) AS value) projected
    WHERE e.org_id<>viewer_org AND e.team_key=robot AND e.event_key=event AND projected.value<>'{}'::jsonb
    ORDER BY e.org_id,s.id,e.match_key,e.id LIMIT 2001;
END $$;

-- Only an explicit expanded audience includes pit visits. No legacy network
-- choice publishes a pit visit or a mechanism photo without a new decision.
CREATE FUNCTION public.get_shared_pit_observations(viewer_org uuid,robot text,event text)
RETURNS TABLE(source_org_id uuid,source_team_number integer,schema_id uuid,schema_version integer,
  event_key text,confidence text,payload jsonb,fields jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
  SELECT e.org_id,o.team_number,s.id,s.version,e.event_key,e.confidence::text,projected.value,
    (SELECT jsonb_agg(jsonb_build_object('key',f->>'key','label',f->>'label','type',f->>'type'))
      FROM jsonb_array_elements(s.schema->'fields') f WHERE projected.value ? (f->>'key'))
  FROM public.pit_scout_entries e JOIN public.scout_schemas s ON s.id=e.schema_id AND s.org_id=e.org_id AND s.type='pit'
  JOIN public.organizations o ON o.id=e.org_id JOIN public.org_scouting_sharing p ON p.org_id=e.org_id
  CROSS JOIN LATERAL (SELECT public.shared_scout_payload(e.payload,s.schema) AS value) projected
  WHERE public.is_org_member(viewer_org) AND e.org_id<>viewer_org AND e.team_key=robot AND e.event_key=event
    AND p.enabled AND p.include_pit AND (p.audience='network' OR p.recipient_org_id=viewer_org) AND projected.value<>'{}'::jsonb
  ORDER BY e.org_id,s.id,e.id LIMIT 501
$$;
REVOKE ALL ON FUNCTION public.get_shared_pit_observations(uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_shared_pit_observations(uuid,text,text) TO vantage_app;
