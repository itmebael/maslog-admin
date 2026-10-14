-- Run in Supabase SQL Editor. This reads metadata, not image contents.
SELECT cp.id AS profile_id, cp.registration_code, doc.kind,
  CASE
    WHEN doc.path IS NULL OR doc.path = '' THEN 'No image saved'
    WHEN doc.path LIKE 'data:%' THEN 'Image stored directly in database'
    WHEN doc.path LIKE 'local-doc:%' THEN 'Image saved only in submitting browser'
    WHEN doc.path LIKE 'http%' THEN 'Image uses a URL; inspect URL access'
    WHEN obj.id IS NOT NULL THEN 'File exists in client-documents; check admin access'
    ELSE 'No matching file in client-documents'
  END AS diagnosis,
  doc.path AS stored_path
FROM public.client_profiles cp
CROSS JOIN LATERAL (VALUES
  ('selfie', cp.selfie_path), ('valid_id', cp.valid_id_path)
) doc(kind, path)
LEFT JOIN storage.objects obj
  ON obj.bucket_id = 'client-documents'
  AND obj.name = regexp_replace(doc.path, '^client-documents/', '')
ORDER BY cp.submitted_at DESC, doc.kind;

SELECT id, name, public FROM storage.buckets WHERE id = 'client-documents';

SELECT policyname, roles, cmd, qual
FROM pg_policies
WHERE schemaname = 'storage' AND tablename = 'objects'
  AND policyname LIKE 'client_documents%';

SELECT u.email, u.status, r.role_code
FROM public.users u JOIN public.roles r ON r.id = u.role_id
WHERE r.role_code = 'admin';
