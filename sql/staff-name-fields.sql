-- Run before using the updated Add/Edit Staff form.
-- Existing full names are preserved; enter their separate parts when editing.
BEGIN;
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS first_name VARCHAR(80),
  ADD COLUMN IF NOT EXISTS middle_name VARCHAR(80),
  ADD COLUMN IF NOT EXISTS last_name VARCHAR(80);

-- Allow three 80-character name parts plus two spaces.
ALTER TABLE public.users ALTER COLUMN full_name TYPE VARCHAR(242);
COMMIT;
