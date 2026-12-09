-- Structured choices are still human-authored text. Keep recognizable email and
-- telephone contact details out of both the match and pit projections. Do not
-- claim this can identify a person's name embedded in an arbitrary robot label.
CREATE FUNCTION public.scout_text_has_contact(value text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
  SELECT coalesce(value,'') ~* '[[:alnum:]._%+-]+@[[:alnum:].-]+\.[[:alpha:]]{2,}'
    OR coalesce(value,'') ~ '(^|[^[:alnum:]])(\+?[0-9][ .()-]*){9,14}[0-9]($|[^[:alnum:]])'
$$;
REVOKE ALL ON FUNCTION public.scout_text_has_contact(text) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.shared_scout_payload(payload jsonb, definition jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,public AS $$
  WITH fields AS (
    SELECT f, f->>'key' AS k, payload->(f->>'key') AS answer, count(*) OVER(PARTITION BY f->>'key') AS occurrences
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(definition->'fields')='array' THEN definition->'fields' ELSE '[]'::jsonb END) f
  )
  SELECT coalesce(jsonb_object_agg(k,answer),'{}'::jsonb) FROM fields
  WHERE k IS NOT NULL AND occurrences=1
    AND k !~* '(^_|scout|user|email|name|note|comment|identity|contact|phone|address|private)'
    AND coalesce(f->>'label','') !~* '(scout|email|name|note|comment|identity|contact|phone|address|private)'
    AND NOT public.scout_text_has_contact(k) AND NOT public.scout_text_has_contact(f->>'label')
    AND (
      (f->>'type' IN ('number','counter','timer','rating','slider','field_position') AND jsonb_typeof(answer)='number')
      OR (f->>'type'='boolean' AND jsonb_typeof(answer)='boolean')
      OR (f->>'type' IN ('select','dropdown','multiple_choice','drivetrain_type') AND jsonb_typeof(answer)='string'
        AND jsonb_typeof(f->'options')='array' AND f->'options' @> jsonb_build_array(answer)
        AND NOT public.scout_text_has_contact(answer#>>'{}'))
      OR (f->>'type'='multi_select' AND jsonb_typeof(answer)='array'
        AND jsonb_typeof(f->'options')='array' AND f->'options' @> answer
        AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(answer)='array' THEN answer ELSE '[]'::jsonb END) a
          WHERE jsonb_typeof(a)<>'string' OR public.scout_text_has_contact(a#>>'{}')))
      OR (f->>'type' IN ('auto_path','field_position') AND jsonb_typeof(answer)='array'
        AND NOT jsonb_path_exists(answer,'$[*] ? (@.type() != "number")'))
    )
$$;
