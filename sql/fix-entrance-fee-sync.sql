-- Run in Supabase SQL Editor to fix "UPDATE requires a WHERE clause".
-- Replaces the existing trigger function without changing saved prices.
BEGIN;

CREATE OR REPLACE FUNCTION public.sync_shared_entrance_fees() RETURNS trigger
LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 UPDATE booking_settings SET
  entrance_adult=(SELECT amount FROM admin_entrance_fees WHERE fee_key='adult'),
  entrance_child=(SELECT amount FROM admin_entrance_fees WHERE fee_key='child'),
  entrance_senior=(SELECT amount FROM admin_entrance_fees WHERE fee_key='senior')
 WHERE id IS NOT NULL;
 RETURN NULL;
END $$;

COMMIT;
