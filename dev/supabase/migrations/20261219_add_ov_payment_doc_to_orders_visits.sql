-- Documento de referência do pagamento efetivado (ex.: nº do processo em outro
-- sistema de pagamento), informado no arquivamento em lote de visitas aprovadas.
-- Usado junto com orders_visits.ov_payment_at. Idempotente. Não altera v_orders_visits.

ALTER TABLE public.orders_visits
    ADD COLUMN IF NOT EXISTS ov_payment_doc text;

COMMENT ON COLUMN public.orders_visits.ov_payment_doc IS
    'Documento/processo de referência em outro sistema de pagamento (arquivamento em lote).';
