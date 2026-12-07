-- Reverte a 20261241: remove a obrigatoriedade e o anexo, e restaura a trava da 20261236.
BEGIN;
DROP TRIGGER IF EXISTS trg_materials_invoices_require_pdf ON public.materials_invoices;
DROP FUNCTION IF EXISTS public.fc_materials_invoices_require_pdf();
DROP FUNCTION IF EXISTS public.fn_materials_invoice_attach(bigint, text, text);
CREATE OR REPLACE FUNCTION public.fc_materials_invoices_lock_finalized()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
    IF TG_OP = 'DELETE' AND current_setting('siges.invoice_delete', true) = OLD.id::text THEN
        RETURN OLD;
    END IF;
    RAISE EXCEPTION 'Nota finalizada não pode ser editada nem cancelada.';
END $$;
NOTIFY pgrst, 'reload schema';
COMMIT;
