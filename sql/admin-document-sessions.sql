-- Run in Supabase SQL Editor before deploying admin-documents.
BEGIN;
CREATE TABLE IF NOT EXISTS public.admin_document_sessions (
  token_hash text PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  password_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.admin_document_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_document_sessions FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.admin_document_sessions TO service_role;
CREATE INDEX IF NOT EXISTS admin_document_sessions_expiry
  ON public.admin_document_sessions(expires_at);
COMMIT;
