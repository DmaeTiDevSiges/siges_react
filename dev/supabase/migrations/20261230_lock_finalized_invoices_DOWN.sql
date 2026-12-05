-- Reverte a 20261230: nota finalizada sem consumo volta a aceitar correção.
BEGIN;
DROP TRIGGER IF EXISTS trg_materials_invoices_lock_update ON public.materials_invoices;
DROP TRIGGER IF EXISTS trg_materials_invoices_lock_delete ON public.materials_invoices;
DROP FUNCTION IF EXISTS public.fc_materials_invoices_lock_finalized();
NOTIFY pgrst, 'reload schema';
COMMIT;
