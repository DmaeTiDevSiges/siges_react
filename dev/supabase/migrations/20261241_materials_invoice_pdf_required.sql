-- ==============================================================================
-- Migration: 20261241_materials_invoice_pdf_required.sql
-- PDF obrigatório para dar entrada na NF, e anexo do PDF em nota já finalizada
-- que ficou sem arquivo (uma vez só; nada mais muda na nota).
-- Requer a 20261236. Aplicar no SQL Editor. Idempotente.
-- Reverter: 20261241_materials_invoice_pdf_required_DOWN.sql
-- ==============================================================================
BEGIN;

CREATE OR REPLACE FUNCTION public.fc_materials_invoices_require_pdf()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
    IF lower(COALESCE(NEW.file_path, '')) NOT LIKE '%.pdf' THEN
        RAISE EXCEPTION 'Anexe o PDF da NF para dar entrada.';
    END IF;
    RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.fc_materials_invoices_require_pdf() FROM PUBLIC, anon, authenticated;

-- Saldo inicial e notas de ajuste são gerados pelo sistema, sem arquivo.
DROP TRIGGER IF EXISTS trg_materials_invoices_require_pdf ON public.materials_invoices;
CREATE TRIGGER trg_materials_invoices_require_pdf
    BEFORE UPDATE OF status ON public.materials_invoices
    FOR EACH ROW WHEN (NEW.status = 'finalized' AND OLD.status IS DISTINCT FROM 'finalized'
                       AND NOT NEW.is_opening AND NOT NEW.is_adjustment)
    EXECUTE FUNCTION public.fc_materials_invoices_require_pdf();

-- A trava cede só à exclusão (20261236) e ao anexo feitos pelas funções.
CREATE OR REPLACE FUNCTION public.fc_materials_invoices_lock_finalized()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
    IF TG_OP = 'DELETE' AND current_setting('siges.invoice_delete', true) = OLD.id::text THEN
        RETURN OLD;
    END IF;
    IF TG_OP = 'UPDATE' AND current_setting('siges.invoice_attach', true) = OLD.id::text THEN
        RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Nota finalizada não pode ser editada nem cancelada.';
END $$;

CREATE OR REPLACE FUNCTION public.fn_materials_invoice_attach(p_id bigint, p_file_path text, p_file_name text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_invoice public.materials_invoices%ROWTYPE;
BEGIN
    SELECT * INTO v_invoice FROM public.materials_invoices WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Nota não encontrada.'; END IF;
    IF NOT (public.fc_materials_invoices_can(v_invoice.provider_company_id, 'create')
            OR public.fc_materials_invoices_can(v_invoice.provider_company_id, 'edit')) THEN
        RAISE EXCEPTION 'Sem permissão para anexar arquivo nesta nota.';
    END IF;
    IF v_invoice.status <> 'finalized' OR v_invoice.is_opening OR v_invoice.is_adjustment
       OR btrim(COALESCE(v_invoice.file_path, '')) <> '' THEN
        RAISE EXCEPTION 'Esta nota não aceita novo anexo.';
    END IF;
    IF COALESCE(p_file_path, '') NOT LIKE 'materials/invoices/%' OR lower(p_file_path) NOT LIKE '%.pdf' THEN
        RAISE EXCEPTION 'Anexe um arquivo PDF.';
    END IF;

    PERFORM set_config('siges.invoice_attach', p_id::text, true);
    UPDATE public.materials_invoices
       SET file_path = p_file_path, file_name = p_file_name,
           updated_at = timezone('America/Sao_Paulo', now()),
           updated_user_id = (SELECT id FROM public.users WHERE uuid = auth.uid())
     WHERE id = p_id;
    PERFORM set_config('siges.invoice_attach', '', true);
END $$;
REVOKE ALL ON FUNCTION public.fn_materials_invoice_attach(bigint, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_materials_invoice_attach(bigint, text, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
