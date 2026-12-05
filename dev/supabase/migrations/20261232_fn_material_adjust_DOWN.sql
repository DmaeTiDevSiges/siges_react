-- Reverte a 20261232: remove a função. Ajustes já feitos permanecem.
BEGIN;
DROP FUNCTION IF EXISTS public.fn_material_adjust(jsonb);
NOTIFY pgrst, 'reload schema';
COMMIT;
