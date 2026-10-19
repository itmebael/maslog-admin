-- Run in the application's Supabase project after its base schema is installed.
-- A missing table stops the migration instead of silently skipping storage.
BEGIN;
ALTER TABLE public.client_profiles
  ADD COLUMN IF NOT EXISTS reject_reason varchar(500);
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS reject_reason varchar(500);
NOTIFY pgrst, 'reload schema';
COMMIT;
