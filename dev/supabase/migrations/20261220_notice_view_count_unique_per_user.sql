-- =====================================================
-- Migration: Contador de visualizações de avisos — uma contagem por usuário
-- Date: 2026-12-20
-- Purpose:
--   Ao abrir um aviso, o contador (cfg_app_notices.view_count) só deve subir
--   se o usuário ainda não tinha visto aquele aviso. Registra quem já viu em
--   cfg_app_notices_views (PK notice_id + user_id) e a RPC
--   increment_notice_view_count incrementa apenas na primeira vez.
--   Em visualizações repetidas, retorna o contador atual sem alterá-lo.
--
--   Observação: visualizações anteriores a esta migration não têm registro por
--   usuário; cada usuário pode contar mais uma vez (a 1ª abertura após aplicar).
--
--   Idempotente. Aplicação manual no SQL Editor do Supabase (ver AGENTS.md).
-- =====================================================

CREATE TABLE IF NOT EXISTS public.cfg_app_notices_views (
    notice_id  INTEGER NOT NULL REFERENCES public.cfg_app_notices(id) ON DELETE CASCADE,
    user_id    BIGINT  NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    viewed_at  TIMESTAMP NOT NULL DEFAULT timezone('America/Sao_Paulo', now()),
    PRIMARY KEY (notice_id, user_id)
);

ALTER TABLE public.cfg_app_notices_views ENABLE ROW LEVEL SECURITY;
-- Sem policies: acesso somente via RPC SECURITY DEFINER.

CREATE OR REPLACE FUNCTION public.increment_notice_view_count(p_notice_id INTEGER)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_count    INTEGER;
    v_inserted INTEGER;
    v_user_id  BIGINT;
BEGIN
    -- Aviso inexistente/inativo: retorna 0 sem erro
    IF NOT EXISTS (
        SELECT 1 FROM public.cfg_app_notices
         WHERE id = p_notice_id AND is_active = TRUE
    ) THEN
        RETURN 0;
    END IF;

    SELECT u.id INTO v_user_id FROM public.users u WHERE u.uuid = auth.uid();

    IF v_user_id IS NOT NULL THEN
        INSERT INTO public.cfg_app_notices_views (notice_id, user_id)
        VALUES (p_notice_id, v_user_id)
        ON CONFLICT DO NOTHING;
        GET DIAGNOSTICS v_inserted = ROW_COUNT;

        IF v_inserted > 0 THEN
            UPDATE public.cfg_app_notices
               SET view_count = COALESCE(view_count, 0) + 1
             WHERE id = p_notice_id;
        END IF;
    END IF;

    SELECT COALESCE(view_count, 0) INTO v_count
      FROM public.cfg_app_notices WHERE id = p_notice_id;

    RETURN COALESCE(v_count, 0);
END;
$$;

REVOKE ALL ON FUNCTION public.increment_notice_view_count(INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.increment_notice_view_count(INTEGER) TO authenticated;
