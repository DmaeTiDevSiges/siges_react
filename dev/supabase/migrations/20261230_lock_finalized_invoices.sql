-- ==============================================================================
-- Migration: 20261230_lock_finalized_invoices.sql
-- Nota fiscal finalizada é definitiva: não pode ser editada, cancelada nem
-- excluída, mesmo sem consumo. Rascunho segue livre. Aplicar no SQL Editor.
-- Idempotente. O "saldo inicial" fica fora (o sistema o cancela ao voltar uma
-- empresa para a compra com autorização).
-- Os trechos do TESTE da 20261226 que cancelam nota finalizada deixam de valer.
-- Reverter: 20261230_lock_finalized_invoices_DOWN.sql
-- ==============================================================================
BEGIN;

CREATE OR REPLACE FUNCTION public.fc_materials_invoices_lock_finalized()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
    RAISE EXCEPTION 'Nota finalizada não pode ser editada nem cancelada.';
END $$;
REVOKE ALL ON FUNCTION public.fc_materials_invoices_lock_finalized() FROM PUBLIC, anon, authenticated;

-- Só os dados da nota: a baixa mexe nos itens, não aqui.
DROP TRIGGER IF EXISTS trg_materials_invoices_lock_update ON public.materials_invoices;
CREATE TRIGGER trg_materials_invoices_lock_update
    BEFORE UPDATE OF provider_company_id, supplier_id, number, series, issued_at, warehouse_id,
                     is_opening, file_path, file_name, status
    ON public.materials_invoices
    FOR EACH ROW WHEN (OLD.status = 'finalized' AND NOT OLD.is_opening)
    EXECUTE FUNCTION public.fc_materials_invoices_lock_finalized();

DROP TRIGGER IF EXISTS trg_materials_invoices_lock_delete ON public.materials_invoices;
CREATE TRIGGER trg_materials_invoices_lock_delete BEFORE DELETE ON public.materials_invoices
    FOR EACH ROW WHEN (OLD.status = 'finalized' AND NOT OLD.is_opening)
    EXECUTE FUNCTION public.fc_materials_invoices_lock_finalized();

NOTIFY pgrst, 'reload schema';
COMMIT;
