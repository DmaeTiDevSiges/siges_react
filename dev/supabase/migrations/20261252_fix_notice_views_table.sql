-- =====================================================
-- Migration: corrige a tabela de visualizações de avisos
-- Date: 2026-12-16 (aplicar DEPOIS da 20261220)
-- Problema:
--   cfg_app_notices_views já existia no banco com user_uuid (uuid) no lugar de
--   user_id (bigint). O CREATE TABLE IF NOT EXISTS da 20261220 manteve a tabela antiga e
--   increment_notice_view_count passou a falhar em toda abertura de aviso:
--   42703 - column "user_id" ... does not exist.
-- Correção:
--   Troca user_uuid por user_id, recriando a tabela. A antiga só é apagada
--   se estiver VAZIA; com registros, ou com objetos dependentes, a migration
--   para com erro e nada é alterado. A função não muda.
-- Idempotente. Aplicação manual no SQL Editor do Supabase.
-- =====================================================

BEGIN;

DO $$
DECLARE
    v_tem_registros BOOLEAN;
BEGIN
    IF to_regclass('public.cfg_app_notices_views') IS NOT NULL
       AND NOT EXISTS (
            SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public'
               AND table_name = 'cfg_app_notices_views'
               AND column_name = 'user_id'
       )
    THEN
        EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.cfg_app_notices_views)' INTO v_tem_registros;
        IF v_tem_registros THEN
            RAISE EXCEPTION 'cfg_app_notices_views tem registros na estrutura antiga: nada foi alterado.';
        END IF;
        DROP TABLE public.cfg_app_notices_views;
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.cfg_app_notices_views (
    notice_id  BIGINT    NOT NULL REFERENCES public.cfg_app_notices(id) ON DELETE CASCADE,
    user_id    BIGINT    NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    viewed_at  TIMESTAMP NOT NULL DEFAULT timezone('America/Sao_Paulo', now()),
    PRIMARY KEY (notice_id, user_id)
);

ALTER TABLE public.cfg_app_notices_views ENABLE ROW LEVEL SECURITY;
-- Sem policies: acesso somente via RPC SECURITY DEFINER.

COMMIT;

-- Conferência: deve listar notice_id, user_id e viewed_at.
SELECT column_name, data_type
  FROM information_schema.columns
 WHERE table_schema = 'public' AND table_name = 'cfg_app_notices_views'
 ORDER BY ordinal_position;
