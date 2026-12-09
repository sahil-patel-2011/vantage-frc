-- NULL means the existing ordered provider pool. Keep the identity even if a key
-- is deleted: an earmarked gift must never silently start spending a different key.
ALTER TABLE public.ai_credit_gifts ADD COLUMN funding_key_id uuid, ADD COLUMN funding_label text,
  ADD COLUMN grant_request_id uuid;
CREATE UNIQUE INDEX ai_credit_grant_retry ON public.ai_credit_gifts(granted_by,grant_request_id)
  WHERE grant_request_id IS NOT NULL;

CREATE FUNCTION public.grant_funded_credit(p_org uuid,p_family text,p_amount numeric,p_expires timestamptz,p_note text,p_key uuid,p_request uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE actor uuid := public.current_app_user_id(); g public.ai_credit_gifts%ROWTYPE; k_label text; new_id uuid;
BEGIN
  IF actor IS NULL OR NOT public.is_platform_admin() THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
  IF p_request IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(actor::text || p_request::text,0));
    SELECT * INTO g FROM public.ai_credit_gifts WHERE granted_by=actor AND grant_request_id=p_request;
    IF FOUND THEN
      IF (g.org_id,g.family,g.amount_usd,g.expires_at,g.note,g.funding_key_id) IS DISTINCT FROM
        (p_org,p_family,p_amount,p_expires,nullif(btrim(p_note),''),p_key) THEN RAISE EXCEPTION 'Gift details changed. Start a new gift.'; END IF;
      RETURN jsonb_build_object('giftId',g.id,'created',false);
    END IF;
  END IF;
  IF p_key IS NOT NULL THEN
    SELECT label INTO k_label FROM public.platform_provider_keys WHERE id=p_key AND disabled_at IS NULL
      AND lower(provider)=public.ai_credit_family_provider(p_family) FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Funding key unavailable' USING ERRCODE='P0002', DETAIL='vantage:key_missing'; END IF;
  END IF;
  new_id := public.grant_ai_credit_gift(p_org,p_family,p_amount,p_expires,p_note);
  UPDATE public.ai_credit_gifts SET funding_key_id=p_key,funding_label=k_label,grant_request_id=p_request WHERE id=new_id;
  RETURN jsonb_build_object('giftId',new_id,'created',true);
END $$;
REVOKE ALL ON FUNCTION public.grant_funded_credit(uuid,text,numeric,timestamptz,text,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.grant_funded_credit(uuid,text,numeric,timestamptz,text,uuid,uuid) TO vantage_app;

CREATE FUNCTION public.resume_funded_credit(p_gift uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE g public.ai_credit_gifts%ROWTYPE;
BEGIN
  IF public.current_app_user_id() IS NULL OR NOT public.is_platform_admin() THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
  SELECT * INTO g FROM public.ai_credit_gifts WHERE id=p_gift FOR UPDATE;
  IF NOT FOUND OR g.expires_at<=now() OR g.amount_usd<=public.ai_credit_gift_spent(g.id) THEN RETURN false; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.platform_provider_keys k WHERE k.disabled_at IS NULL AND lower(k.provider)=public.ai_credit_family_provider(g.family)
    AND (g.funding_key_id IS NULL OR k.id=g.funding_key_id)) THEN RETURN false; END IF;
  IF g.revoked_at IS NOT NULL THEN
    UPDATE public.ai_credit_gifts SET revoked_at=NULL,revoked_by=NULL WHERE id=p_gift;
    INSERT INTO public.admin_actions(actor_user_id,action,target_org_id,payload) VALUES(public.current_app_user_id(),'ai_credit.resumed',g.org_id,jsonb_build_object('giftId',p_gift));
  END IF;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.resume_funded_credit(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resume_funded_credit(uuid) TO vantage_app;

CREATE OR REPLACE FUNCTION public.ai_credit_gift_for_org(p_org uuid)
RETURNS TABLE(gift_id uuid,family text,amount_usd numeric,spent_usd numeric,expires_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
  SELECT g.id,g.family,g.amount_usd,s.spent,g.expires_at FROM public.ai_credit_gifts g
    CROSS JOIN LATERAL (SELECT public.ai_credit_gift_spent(g.id) AS spent) s
    WHERE public.is_org_member(p_org) AND g.org_id=p_org AND g.revoked_at IS NULL AND (g.expires_at IS NULL OR g.expires_at>now())
      AND EXISTS(SELECT 1 FROM public.platform_provider_keys k WHERE k.disabled_at IS NULL
        AND lower(k.provider)=public.ai_credit_family_provider(g.family) AND (g.funding_key_id IS NULL OR k.id=g.funding_key_id))
    ORDER BY (g.amount_usd-s.spent>=0.05) DESC,(g.amount_usd>s.spent) DESC,g.expires_at ASC NULLS LAST,g.granted_at LIMIT 1
$$;
CREATE OR REPLACE FUNCTION public.ai_credit_gift_alert_due(p_gift uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE g public.ai_credit_gifts%ROWTYPE; spent numeric;
BEGIN
  SELECT * INTO g FROM public.ai_credit_gifts WHERE id=p_gift FOR UPDATE;
  spent:=public.ai_credit_gift_settled(p_gift);
  IF g.alerted_exhausted_at IS NULL AND spent>=g.amount_usd THEN
    UPDATE public.ai_credit_gifts SET alerted_exhausted_at=now(),alerted_80_at=coalesce(alerted_80_at,now()) WHERE id=p_gift;
    PERFORM public.ai_credit_gift_notify(p_gift,'exhausted'); RETURN 'exhausted';
  ELSIF g.alerted_80_at IS NULL AND spent>=0.8*g.amount_usd THEN
    UPDATE public.ai_credit_gifts SET alerted_80_at=now() WHERE id=p_gift;
    PERFORM public.ai_credit_gift_notify(p_gift,'80'); RETURN '80';
  END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.ai_credit_gift_keys(p_gift uuid)
RETURNS TABLE (key_id uuid,label text,key_env text,key_ciphertext text,key_nonce text,key_auth_tag text,encrypted_dek text,kms_key_id text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT k.id,k.label,k.key_env,k.key_ciphertext,k.key_nonce,k.key_auth_tag,k.encrypted_dek,k.kms_key_id
  FROM public.ai_credit_gifts g JOIN public.platform_provider_keys k ON lower(k.provider)=public.ai_credit_family_provider(g.family)
  WHERE g.id=p_gift AND public.is_org_member(g.org_id) AND g.revoked_at IS NULL AND (g.expires_at IS NULL OR g.expires_at>now())
    AND k.disabled_at IS NULL AND (g.funding_key_id IS NULL OR k.id=g.funding_key_id)
  ORDER BY k.priority,k.created_at
$$;
