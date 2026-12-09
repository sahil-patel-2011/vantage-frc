-- Old hand-entered alumni stay intact. A graduation is idempotent and keeps no contact details.
ALTER TABLE public.team_alumni ADD COLUMN former_user_id uuid REFERENCES public.users(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX team_alumni_former_user ON public.team_alumni(org_id,former_user_id) WHERE former_user_id IS NOT NULL;
CREATE POLICY graduation_only_by_leads ON public.team_alumni AS RESTRICTIVE FOR INSERT TO vantage_app
  WITH CHECK(former_user_id IS NULL OR public.has_org_role(org_id,ARRAY['owner','admin']::public.org_role[]));
-- Administrative removal used to leave live calendar URLs and device-specific access behind.
-- Do not remove the person's account, their reports, or their other teams' credentials.
CREATE FUNCTION public.end_departed_member_access() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  DELETE FROM public.calendar_feed_tokens WHERE org_id=OLD.org_id AND user_id=OLD.user_id;
  DELETE FROM public.member_llm_keys WHERE org_id=OLD.org_id AND user_id=OLD.user_id;
  DELETE FROM public.membership_hub_access WHERE org_id=OLD.org_id AND user_id=OLD.user_id;
  DELETE FROM public.push_subscriptions WHERE org_id=OLD.org_id AND user_id=OLD.user_id;
  RETURN OLD;
END $$;
REVOKE ALL ON FUNCTION public.end_departed_member_access() FROM PUBLIC;
CREATE TRIGGER end_removed_member_access AFTER DELETE ON public.memberships FOR EACH ROW EXECUTE FUNCTION public.end_departed_member_access();
