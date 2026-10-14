-- Run in Supabase SQL Editor. Keep registration documents private.
BEGIN;
CREATE OR REPLACE FUNCTION public.can_review_client_documents()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog
AS $$
  SELECT EXISTS (
    SELECT 1 FROM auth.users a
    JOIN public.users u ON lower(btrim(u.email)) = lower(btrim(a.email))
    JOIN public.roles r ON r.id = u.role_id
    WHERE a.id = auth.uid() AND a.email_confirmed_at IS NOT NULL
      AND u.status = 'active' AND r.role_code = 'admin'
  );
$$;
REVOKE ALL ON FUNCTION public.can_review_client_documents() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_review_client_documents() TO authenticated;
DROP POLICY IF EXISTS client_documents_admin_read ON storage.objects;
CREATE POLICY client_documents_admin_read ON storage.objects
FOR SELECT TO authenticated
USING (
  bucket_id = 'client-documents'
  AND public.can_review_client_documents()
);
CREATE OR REPLACE FUNCTION public.client_document_status(document_path text)
RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog
AS $$
BEGIN
  IF NOT public.can_review_client_documents() THEN RETURN 'admin_verification_required'; END IF;
  IF EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'client-documents' AND name = document_path)
    THEN RETURN 'exists'; END IF;
  RETURN 'missing';
END;
$$;
REVOKE ALL ON FUNCTION public.client_document_status(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.client_document_status(text) TO authenticated;
COMMIT;
