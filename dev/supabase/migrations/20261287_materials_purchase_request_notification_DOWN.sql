-- Reverte a 20261287: solicitação de compra deixa de avisar quem autoriza.
BEGIN;
DROP TRIGGER IF EXISTS trg_materials_purchase_notify_request ON public.materials_purchases;
DROP FUNCTION IF EXISTS public.fc_materials_purchase_notify_request();
COMMIT;
