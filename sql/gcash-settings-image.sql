-- Run in Supabase SQL Editor if uploading a GCash QR image reports
-- "value too long for type character varying(500)".
-- Existing settings and images are preserved.
BEGIN;
ALTER TABLE public.gcash_settings ALTER COLUMN qr_image_path TYPE TEXT;
COMMIT;
