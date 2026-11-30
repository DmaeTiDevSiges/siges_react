-- ==============================================================================
-- Migration: 20261120_create_ova_processing_logs_and_rejection_reasons.sql
-- Fluxo do relatório do ativo (etapas): cria o que a RPC de transição vai usar.
--   1. cfg_orders_visits_assets_rejection_reasons  (motivos de rejeição + seed)
--   2. orders_visits_assets_processing_logs        (histórico de etapas)
--   3. orders_visits_assets: + disapproved_reason_id, filed_user_id, filed_at
--
-- Só ADICIONA objetos. Não altera v_orders_visits_assets / v_orders_visits e não
-- cria trigger nem RLS em orders_visits_assets (o APK atual grava direto nela).
-- Aplicar manualmente no SQL Editor. Idempotente.
-- Reverter: 20261120_create_ova_processing_logs_and_rejection_reasons_DOWN.sql
--
-- ------------------------------------------------------------------------------
-- CONFERIR NO BANCO VIVO (antes de aplicar) — sem acesso ao banco ao escrever
-- Premissas tiradas de dev/supabase/schema.sql (dump 2026-09-23) e da migration
-- 20261026_client_scope.sql, que podem estar defasados:
--
-- (a) As tabelas novas NÃO existem (esperado: 0 linhas):
--       SELECT table_name FROM information_schema.tables
--        WHERE table_schema = 'public' AND table_name IN
--          ('cfg_orders_visits_assets_rejection_reasons',
--           'orders_visits_assets_processing_logs');
--
-- (b) As colunas novas NÃO existem em orders_visits_assets (esperado: 0 linhas;
--     se existirem com outro tipo, ajustar antes de aplicar):
--       SELECT column_name, data_type FROM information_schema.columns
--        WHERE table_schema = 'public' AND table_name = 'orders_visits_assets'
--          AND column_name IN ('disapproved_reason_id','filed_user_id','filed_at');
--
-- (c) A visibilidade de leitura de orders_visits_assets é a assumida: política
--     permissiva "Universal Access" (USING true) + restritiva client_scope_all
--     (EXISTS orders_visits E EXISTS assets, via escopo de cliente). A policy do
--     log abaixo NÃO copia a expressão: usa EXISTS sobre orders_visits_assets, que
--     já herda toda RLS viva dessa tabela. Conferir as policies reais:
--       SELECT policyname, permissive, cmd, roles, qual
--         FROM pg_policies
--        WHERE schemaname = 'public' AND tablename = 'orders_visits_assets';
--
-- (d) orders_visits_assets.id é bigint e a coluna processing_id é bigint (aqui os
--     campos do log são smallint, como no plano; valores 1..5 cabem):
--       SELECT column_name, data_type FROM information_schema.columns
--        WHERE table_schema = 'public' AND table_name = 'orders_visits_assets'
--          AND column_name IN ('id','processing_id');
--
-- (e) Privilégios: confirmar que authenticated ficou só com SELECT no log e na
--     tabela de motivos (sem TRUNCATE etc.):
--       SELECT table_name, grantee, privilege_type
--         FROM information_schema.role_table_grants
--        WHERE table_schema = 'public'
--          AND table_name IN ('orders_visits_assets_processing_logs',
--                             'cfg_orders_visits_assets_rejection_reasons')
--        ORDER BY table_name, grantee, privilege_type;
--
-- Depois de aplicar, o seed deve ter 8 linhas:
--       SELECT * FROM public.cfg_orders_visits_assets_rejection_reasons
--        ORDER BY sort, id;
-- ------------------------------------------------------------------------------

BEGIN;

-- ── 1) Motivos de rejeição ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.cfg_orders_visits_assets_rejection_reasons (
    id           smallint NOT NULL,
    description  character varying NOT NULL,
    section      character varying NULL,  -- before|checklist|activities|materials|movement|after|recorder|alerts ou NULL
    sort         smallint DEFAULT 0,
    is_available boolean DEFAULT true,
    is_deleted   boolean DEFAULT false,
    CONSTRAINT cfg_orders_visits_assets_rejection_reasons_pkey PRIMARY KEY (id)
);

INSERT INTO public.cfg_orders_visits_assets_rejection_reasons
    (id, description, section, sort) VALUES
    (1,  'Fotos do antes',       'before',     1),
    (2,  'Fotos do depois',      'after',      2),
    (3,  'Checklist incompleto', 'checklist',  3),
    (4,  'Atividades',           'activities', 4),
    (5,  'Materiais',            'materials',  5),
    (6,  'Movimentação',         'movement',   6),
    (7,  'Registrador',          'recorder',   7),
    (99, 'Outro',                NULL,         99)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.cfg_orders_visits_assets_rejection_reasons ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow all authenticated read"
    ON public.cfg_orders_visits_assets_rejection_reasons;
CREATE POLICY "Allow all authenticated read"
    ON public.cfg_orders_visits_assets_rejection_reasons
    FOR SELECT USING (auth.role() = 'authenticated');

REVOKE ALL ON public.cfg_orders_visits_assets_rejection_reasons FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.cfg_orders_visits_assets_rejection_reasons TO authenticated;

-- ── 2) Histórico de etapas do relatório do ativo ─────────────────────────────
-- asset_snapshot = valores reais de assets ANTES de aplicar a movimentação;
-- asset_applied  = valores gravados pela aprovação (só em logs 'approve' com
-- is_moved). Chaves = colunas de assets: status_id, status_at, unit_id, tag_id,
-- tag_sub_id, unit_asset_tag_id, priority_id, comments.
CREATE TABLE IF NOT EXISTS public.orders_visits_assets_processing_logs (
    id                 bigserial PRIMARY KEY,
    ova_id             bigint NOT NULL,
    ov_id              bigint NOT NULL,
    action             character varying NOT NULL,
    from_processing_id smallint,
    to_processing_id   smallint,
    user_id            bigint NULL CHECK (user_id IS NOT NULL OR action = 'file'),
    notes              text,
    reason_id          smallint NULL,
    changed_fields     jsonb NULL,
    asset_snapshot     jsonb NULL,
    asset_applied      jsonb NULL,
    client_uuid        uuid NULL,
    created_at         timestamp NOT NULL DEFAULT TIMEZONE('America/Sao_Paulo', CURRENT_TIMESTAMP)
);

CREATE INDEX IF NOT EXISTS idx_ova_processing_logs_ova_created
    ON public.orders_visits_assets_processing_logs (ova_id, created_at);

CREATE UNIQUE INDEX IF NOT EXISTS uq_ova_processing_logs_client_uuid
    ON public.orders_visits_assets_processing_logs (client_uuid)
    WHERE client_uuid IS NOT NULL;

ALTER TABLE public.orders_visits_assets_processing_logs ENABLE ROW LEVEL SECURITY;

-- Lê o log quem enxerga o OVA: o EXISTS passa pela RLS de orders_visits_assets
-- (inclui o escopo por cliente). Sem policy de INSERT/UPDATE/DELETE: só a RPC
-- (SECURITY DEFINER) escreve.
DROP POLICY IF EXISTS ova_processing_logs_select
    ON public.orders_visits_assets_processing_logs;
CREATE POLICY ova_processing_logs_select
    ON public.orders_visits_assets_processing_logs
    FOR SELECT TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.orders_visits_assets ova
         WHERE ova.id = orders_visits_assets_processing_logs.ova_id
    ));

REVOKE ALL ON public.orders_visits_assets_processing_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.orders_visits_assets_processing_logs TO authenticated;

-- ── 3) Colunas novas em orders_visits_assets (nullable; APK atual ignora) ────
ALTER TABLE public.orders_visits_assets
    ADD COLUMN IF NOT EXISTS disapproved_reason_id smallint NULL,
    ADD COLUMN IF NOT EXISTS filed_user_id         bigint   NULL,
    ADD COLUMN IF NOT EXISTS filed_at              timestamp NULL;

COMMIT;

NOTIFY pgrst, 'reload schema';
