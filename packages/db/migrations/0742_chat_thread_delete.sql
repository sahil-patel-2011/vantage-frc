-- Deletion is explicit and creator-only; the existing FK removes the transcript.
-- Do not remove historical conversations based on age or the history page size.
CREATE POLICY threads_creator_delete ON agent_threads FOR DELETE TO vantage_app
  USING (org_id=current_app_org_id() AND is_org_member(org_id) AND created_by=current_app_user_id()
    AND (scope='private' OR has_org_role(org_id,ARRAY['owner','admin','scout']::org_role[])));
CREATE INDEX IF NOT EXISTS agent_threads_org_history_idx ON agent_threads(org_id, updated_at DESC, id DESC);

-- A teammate's reply should also move a shared thread to the top of History.
CREATE FUNCTION touch_chat_thread_on_message() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  UPDATE public.agent_threads SET updated_at=greatest(updated_at,NEW.created_at)
  WHERE id=NEW.thread_id AND org_id=NEW.org_id;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION touch_chat_thread_on_message() FROM PUBLIC;
CREATE TRIGGER agent_message_thread_activity AFTER INSERT ON agent_messages
FOR EACH ROW EXECUTE FUNCTION touch_chat_thread_on_message();
