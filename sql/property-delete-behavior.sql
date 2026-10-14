-- Run after sql/supabase-availability.sql (or sql/supabase-release.sql).
-- Safe to rerun. Deleting a property preserves booking and walk-in history,
-- clears its reservation holds, and sets history foreign keys to NULL.
BEGIN;

ALTER TABLE public.bookings
 DROP CONSTRAINT IF EXISTS bookings_property_id_fkey;
ALTER TABLE public.bookings
 ADD CONSTRAINT bookings_property_id_fkey
 FOREIGN KEY (property_id) REFERENCES public.staff_properties(id)
 ON DELETE SET NULL;

ALTER TABLE public.walk_in_items
 DROP CONSTRAINT IF EXISTS walk_in_items_property_id_fkey;
ALTER TABLE public.walk_in_items
 ADD CONSTRAINT walk_in_items_property_id_fkey
 FOREIGN KEY (property_id) REFERENCES public.staff_properties(id)
 ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.release_deleted_property_reservations()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 UPDATE public.bookings
 SET property_released = TRUE
 WHERE property_id = OLD.id AND NOT property_released;

 UPDATE public.walk_in_items
 SET rental_released = TRUE
 WHERE property_id = OLD.id AND NOT rental_released;

 DELETE FROM public.resource_reservations
 WHERE resource_key = 'property:' || OLD.id;
 RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS release_deleted_property_reservations
 ON public.staff_properties;
CREATE TRIGGER release_deleted_property_reservations
 BEFORE DELETE ON public.staff_properties
 FOR EACH ROW EXECUTE FUNCTION public.release_deleted_property_reservations();

COMMIT;
