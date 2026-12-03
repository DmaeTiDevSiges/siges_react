-- Confirmação de equipe e transporte pelo líder ao iniciar a visita.
-- APLICAR MANUALMENTE no SQL Editor. Não altera views nem RPCs de criação de visita.

ALTER TABLE public.orders_visits
    ADD COLUMN IF NOT EXISTS ov_setup_confirmed_at timestamp without time zone,
    ADD COLUMN IF NOT EXISTS ov_setup_confirmed_by bigint REFERENCES public.users(id);

-- Visitas já existentes ficam como confirmadas (não pedir confirmação retroativa).
UPDATE public.orders_visits
   SET ov_setup_confirmed_at = COALESCE(ov_started_at, timezone('America/Sao_Paulo', now()))
 WHERE ov_setup_confirmed_at IS NULL;
