-- Run in Supabase SQL Editor before using the expanded Add New Account form.
BEGIN;
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS first_name varchar(80),
  ADD COLUMN IF NOT EXISTS middle_name varchar(80),
  ADD COLUMN IF NOT EXISTS last_name varchar(80),
  ADD COLUMN IF NOT EXISTS suffix varchar(10),
  ADD COLUMN IF NOT EXISTS region varchar(100),
  ADD COLUMN IF NOT EXISTS gender varchar(30),
  ADD COLUMN IF NOT EXISTS date_of_birth date,
  ADD COLUMN IF NOT EXISTS province varchar(100),
  ADD COLUMN IF NOT EXISTS city_municipality varchar(100),
  ADD COLUMN IF NOT EXISTS barangay varchar(100),
  ADD COLUMN IF NOT EXISTS street_address varchar(250),
  ADD COLUMN IF NOT EXISTS zip_code varchar(4);
-- New fields are nullable to preserve existing accounts.
-- Age is calculated from date_of_birth in the UI so it stays current.
NOTIFY pgrst, 'reload schema';
COMMIT;
