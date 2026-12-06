-- Reverte a 20261236. A tabela de registro das exclusões é mantida.
BEGIN;
DROP FUNCTION IF EXISTS public.fn_materials_invoice_delete(bigint, text);
CREATE OR REPLACE FUNCTION public.fc_materials_invoices_lock_finalized()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
    RAISE EXCEPTION 'Nota finalizada não pode ser editada nem cancelada.';
END $$;
NOTIFY pgrst, 'reload schema';
COMMIT;
