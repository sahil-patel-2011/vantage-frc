-- One team-data operation, not a schema migration or a default for future teams.
-- On the approved Vantage database, run as the app login with the publishing
-- team admin's own Vantage user ID. No team ID or team number is taken as input.
-- PGDATABASE="${VANTAGE_DATABASE_URL:?}" PGOPTIONS="-c app.user_id=${VANTAGE_USER_ID:?}" psql -X -v ON_ERROR_STOP=1 -f scripts/add-team-6925-cad-resource.sql
BEGIN ISOLATION LEVEL READ COMMITTED;
SET LOCAL ROLE vantage_app;

DO $resource$
DECLARE
  team uuid;
  actor uuid := current_app_user_id();
  repo constant text := 'https://github.com/sahil-patel-2011/frc-cad-skills';
  resource_title constant text := 'FRC design with Claude Code';
  -- Match the repository and its subpages, not a similarly named fork.
  repo_url constant text := 'https?://(www\.)?github\.com/sahil-patel-2011/frc-cad-skills(\.git)?([/?#)"[:space:]]|$)';
  -- The player renders Markdown links in editor steps, not URLs in summaries.
  entry_link constant text := '\[[^]]+\]\(https?://github\.com/sahil-patel-2011/frc-cad-skills(/blob/main/(README|START-HERE)\.md|/)?(#[^ )]+)?\)';
  existing team_lessons%ROWTYPE;
  lesson_id uuid;
BEGIN
  SELECT o.id INTO team FROM organizations o
   WHERE o.team_number = 6925 AND has_org_role(o.id, ARRAY['owner','admin']::org_role[])
   FOR SHARE;
  IF team IS NULL THEN
    RAISE EXCEPTION 'Choose an existing Team 6925 owner or admin to publish this resource.';
  END IF;
  PERFORM set_config('app.org_id', team::text, true);
  -- Two operators running this addition at once must see one another's insert.
  PERFORM pg_advisory_xact_lock(hashtextextended(team::text || repo, 0));

  BEGIN
    SELECT l.* INTO STRICT existing FROM team_lessons l
     WHERE l.org_id = team AND (
       lower(trim(l.title)) = lower(resource_title) OR
       l.summary ~* repo_url OR l.body::text ~* repo_url
     );
  EXCEPTION
    WHEN NO_DATA_FOUND THEN NULL;
    WHEN TOO_MANY_ROWS THEN
      RAISE EXCEPTION 'Multiple matching Team 6925 resources already exist. Nothing was changed.';
  END;

  IF existing.id IS NOT NULL THEN
    IF existing.status <> 'published' OR existing.source <> 'editor' OR NOT EXISTS (
      SELECT FROM jsonb_array_elements(existing.body->'steps') step WHERE step->>'text' ~* entry_link
    ) THEN
      RAISE EXCEPTION 'Matching Team 6925 lesson % is not published with the repository or setup link. Nothing was changed.', existing.id;
    END IF;
    RAISE NOTICE 'Already present: /learn/team/%?orgId=%', existing.id, team;
    RETURN;
  END IF;

  INSERT INTO team_lessons (org_id, title, summary, status, body, created_by, updated_by, published_at)
  VALUES (team, resource_title, 'Use Sahil Patel’s Claude Code skills to design an FRC robot in Onshape.',
    'published', jsonb_build_object('steps', jsonb_build_array(jsonb_build_object(
      'id', 'start', 'title', 'Set up the CAD skills',
      'text', format('Open [Sahil Patel’s FRC CAD Skills](%s) and follow the [Claude Code setup guide](%s/blob/main/START-HERE.md#claude-code). Copy the skill folders into your project’s `.claude/skills/`, then run `/frc-cad-pipeline` in Claude Code.', repo, repo)
    )), 'practice', '[]'::jsonb), actor, actor, now())
  RETURNING id INTO lesson_id;
  RAISE NOTICE 'Added: /learn/team/%?orgId=%', lesson_id, team;
END
$resource$;
COMMIT;
