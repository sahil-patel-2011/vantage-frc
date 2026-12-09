-- Acquire all affected team locks in the same order, BEFORE the existing account
-- deletion function checks for a sole owner or takes its user lock. At READ COMMITTED
-- a waiting co-owner sees the first departure before deciding whether theirs is legal.
ALTER FUNCTION public.delete_my_account(text) RENAME TO delete_my_account_after_team_locks;
REVOKE ALL ON FUNCTION public.delete_my_account_after_team_locks(text) FROM PUBLIC,vantage_app;
CREATE FUNCTION public.delete_my_account(p_confirm text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE actor uuid:=public.current_app_user_id();
BEGIN
  IF actor IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
  PERFORM o.id FROM public.organizations o JOIN public.memberships m ON m.org_id=o.id
    WHERE m.user_id=actor ORDER BY o.id FOR UPDATE OF o;
  PERFORM public.delete_my_account_after_team_locks(p_confirm);
END $$;
REVOKE ALL ON FUNCTION public.delete_my_account(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_my_account(text) TO vantage_app;

-- The owner surface is not an alternate entrance to the platform-admin operation.
CREATE FUNCTION public.delete_owned_team(p_org uuid,p_confirm text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  IF public.has_org_role(p_org,ARRAY['owner']::public.org_role[]) IS NOT TRUE THEN
    RAISE EXCEPTION 'Only an owner can delete the team' USING ERRCODE='42501',DETAIL='vantage:not_owner';
  END IF;
  PERFORM 1 FROM public.organizations WHERE id=p_org FOR UPDATE;
  IF public.has_org_role(p_org,ARRAY['owner']::public.org_role[]) IS NOT TRUE THEN
    RAISE EXCEPTION 'Only an owner can delete the team' USING ERRCODE='42501',DETAIL='vantage:not_owner';
  END IF;
  PERFORM public.delete_team(p_org,p_confirm);
END $$;
REVOKE ALL ON FUNCTION public.delete_owned_team(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_owned_team(uuid,text) TO vantage_app;

-- The profile FK in 0271 alone doesn't bind a slot and its profile to the same org.
-- Do not guess ownership or delete legacy rows. Readers also join on both keys.
ALTER TABLE public.alumni_network_profiles ADD CONSTRAINT alumni_profile_org_identity UNIQUE(org_id,id);
ALTER TABLE public.alumni_network_mentor_slots ADD CONSTRAINT alumni_slot_team_profile
  FOREIGN KEY(org_id,profile_id) REFERENCES public.alumni_network_profiles(org_id,id) ON DELETE CASCADE NOT VALID;
-- The old single-column cascade must not affect a legacy slot belonging to a different team.
ALTER TABLE public.alumni_network_mentor_slots DROP CONSTRAINT alumni_network_mentor_slots_profile_id_fkey;
DO $$ BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.alumni_network_mentor_slots s LEFT JOIN public.alumni_network_profiles p ON p.id=s.profile_id AND p.org_id=s.org_id WHERE p.id IS NULL) THEN
    ALTER TABLE public.alumni_network_mentor_slots VALIDATE CONSTRAINT alumni_slot_team_profile;
  END IF;
END $$;
