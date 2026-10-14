-- Run in Supabase SQL Editor after the main schema.
BEGIN;
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT REFERENCES public.users(id) ON DELETE SET NULL,
  portal public.portal_type,
  action VARCHAR(80) NOT NULL,
  table_name VARCHAR(80),
  record_id VARCHAR(80),
  details TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs (created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action_created ON public.audit_logs (action, created_at DESC);

-- Match the application's existing custom-session database access model.
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS maslog_anon_all ON public.audit_logs;
DROP POLICY IF EXISTS system_logs_read ON public.audit_logs;
CREATE POLICY system_logs_read ON public.audit_logs FOR SELECT TO anon, authenticated USING (true);
GRANT SELECT ON public.audit_logs TO anon, authenticated;
DROP POLICY IF EXISTS system_logs_insert ON public.audit_logs;
CREATE POLICY system_logs_insert ON public.audit_logs FOR INSERT TO anon, authenticated WITH CHECK (true);
GRANT INSERT ON public.audit_logs TO anon, authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.audit_logs_id_seq TO anon, authenticated;
REVOKE UPDATE, DELETE ON public.audit_logs FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.record_system_change()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  old_row JSONB := '{}'::JSONB;
  new_row JSONB := '{}'::JSONB;
  changed TEXT;
  target_id TEXT;
BEGIN
  IF TG_OP <> 'INSERT' THEN old_row := to_jsonb(OLD); END IF;
  IF TG_OP <> 'DELETE' THEN new_row := to_jsonb(NEW); END IF;
  IF TG_OP = 'UPDATE' THEN
    SELECT string_agg(key, ', ' ORDER BY key) INTO changed
    FROM jsonb_each(new_row)
    WHERE value IS DISTINCT FROM old_row -> key AND key <> 'updated_at';
    IF changed IS NULL THEN RETURN NEW; END IF;
  END IF;
  target_id := COALESCE(new_row ->> 'id', old_row ->> 'id', new_row ->> 'user_id', old_row ->> 'user_id');
  INSERT INTO public.audit_logs (action, table_name, record_id, details)
  VALUES (TG_OP, TG_TABLE_NAME, target_id,
    TG_OP || ' ' || TG_TABLE_NAME || COALESCE(' #' || target_id, '') || COALESCE(' | Changed fields: ' || changed, ''));
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.record_system_change() FROM PUBLIC;

DO $$
DECLARE table_to_log TEXT;
BEGIN
  FOREACH table_to_log IN ARRAY ARRAY[
    'users', 'staff_profiles', 'staff_account_archives', 'client_profiles',
    'bookings', 'walk_in_transactions', 'qr_verifications', 'booking_feedback',
    'admin_entrance_fees', 'admin_cottages', 'system_settings', 'staff_properties',
    'gcash_settings', 'booking_settings', 'unavailable_dates'
  ] LOOP
    IF to_regclass('public.' || table_to_log) IS NOT NULL THEN
      EXECUTE format('DROP TRIGGER IF EXISTS trg_system_log ON public.%I', table_to_log);
      EXECUTE format('CREATE TRIGGER trg_system_log AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.record_system_change()', table_to_log);
    END IF;
  END LOOP;
END;
$$;
COMMIT;
