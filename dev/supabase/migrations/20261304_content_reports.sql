-- ============================================================================
-- Migration: 20261304_content_reports.sql
-- Depende de: 20261113 (fn_users_caller). Se o escopo por cliente (20261026) for
-- aplicado depois, a denúncia passa a respeitá-lo sem nova migration.
-- Spec: docs/superpowers/specs/2026-12-31-denunciar-conteudo-design.md
--
-- Denúncia de mensagem do chat da visita e de resposta do Assistente.
--   1. Tabela content_reports (o app não lê nem grava direto nela)
--   2. fn_content_report_chat e fn_content_report_ai: true = registrada,
--      false = a pessoa já tinha denunciado
--   3. Aviso no sininho, sem WhatsApp, para os administradores da empresa de quem
--      denunciou e os super administradores; nunca para o autor da mensagem
--
-- Aplicar manualmente no SQL Editor e reiniciar o container rest. Idempotente.
-- Aplicar ANTES de publicar a versão do app com o botão Denunciar.
-- Reverter: 20261304_content_reports_DOWN.sql · Teste: 20261304_content_reports_TESTE.sql
--
-- Para consultar as denúncias:
--   SELECT r.created_at, q.name_short AS quem, a.name_short AS autor, r.source,
--          r.ov_id, r.reason, r.content, r.comments
--     FROM public.content_reports r
--     LEFT JOIN public.users q ON q.id = r.reporter_id
--     LEFT JOIN public.users a ON a.id = r.author_id
--    ORDER BY r.created_at DESC;
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.content_reports (
    id          bigserial PRIMARY KEY,
    source      text NOT NULL CHECK (source IN ('CHAT', 'AI')),
    reporter_id bigint REFERENCES public.users (id) ON DELETE SET NULL,
    author_id   bigint REFERENCES public.users (id) ON DELETE SET NULL,
    company_id  bigint,
    ov_id       bigint REFERENCES public.orders_visits (id) ON DELETE SET NULL,
    chat_id     bigint REFERENCES public.orders_visits_chat (id) ON DELETE SET NULL,
    content     text NOT NULL,
    reason      text NOT NULL CHECK (reason IN ('OFFENSIVE', 'SEXUAL', 'VIOLENCE', 'FALSE_INFO', 'OTHER')),
    comments    text CHECK (char_length(comments) <= 500),
    created_at  timestamp NOT NULL DEFAULT timezone('America/Sao_Paulo', now())
);

COMMENT ON TABLE public.content_reports IS
    'Denúncias de mensagens do chat da visita (CHAT) e de respostas do Assistente (AI). content é a cópia do texto denunciado.';

CREATE UNIQUE INDEX IF NOT EXISTS uq_content_reports_chat
    ON public.content_reports (reporter_id, chat_id) WHERE source = 'CHAT';
CREATE UNIQUE INDEX IF NOT EXISTS uq_content_reports_ai
    ON public.content_reports (reporter_id, ov_id, md5(content)) WHERE source = 'AI';
CREATE INDEX IF NOT EXISTS idx_content_reports_chat_id ON public.content_reports (chat_id);
CREATE INDEX IF NOT EXISTS idx_content_reports_ov_id ON public.content_reports (ov_id);
CREATE INDEX IF NOT EXISTS idx_content_reports_author_id ON public.content_reports (author_id);

-- Sem política: só as funções abaixo e o SQL Editor alcançam a tabela.
ALTER TABLE public.content_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.content_reports FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.content_reports_id_seq FROM PUBLIC, anon, authenticated;

-- ── Parte comum: confere o acesso, grava e avisa (não é chamada pelo app) ───
CREATE OR REPLACE FUNCTION public.fn_content_report_save(
    p_source text, p_ov_id bigint, p_chat_id bigint, p_author_id bigint,
    p_content text, p_reason text, p_comments text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_me       record;
    v_name     text;
    v_author   text;
    v_mask     text;
    v_id       bigint;
    v_in_scope boolean := true;
    v_comments text := NULLIF(btrim(p_comments), '');
    v_reason   text := CASE p_reason
        WHEN 'OFFENSIVE'  THEN 'Ofensivo ou assédio'
        WHEN 'SEXUAL'     THEN 'Sexual'
        WHEN 'VIOLENCE'   THEN 'Violência ou ameaça'
        WHEN 'FALSE_INFO' THEN 'Informação falsa ou perigosa'
        WHEN 'OTHER'      THEN 'Outro' END;
BEGIN
    SELECT * INTO v_me FROM public.fn_users_caller();
    IF v_me.user_id IS NULL THEN
        RAISE EXCEPTION 'Usuário não identificado.' USING ERRCODE = '42501';
    END IF;
    IF v_reason IS NULL THEN
        RAISE EXCEPTION 'Informe o motivo da denúncia.' USING ERRCODE = '22023';
    END IF;
    IF char_length(v_comments) > 500 THEN
        RAISE EXCEPTION 'O comentário pode ter até 500 caracteres.' USING ERRCODE = '22023';
    END IF;

    SELECT COALESCE(v.ov_mask::text, v.id::text) INTO v_mask
      FROM public.orders_visits v WHERE v.id = p_ov_id;

    -- Escopo por cliente (20261026) ainda não aplicado: todos enxergam as visitas.
    -- Com ele, vale a regra da política client_scope_all. EXECUTE porque as funções
    -- podem não existir.
    IF v_mask IS NOT NULL AND to_regprocedure('public.fc_scope_is_unrestricted()') IS NOT NULL THEN
        EXECUTE 'SELECT public.fc_scope_is_unrestricted()
                     OR EXISTS (SELECT 1 FROM public.orders_visits v JOIN public.orders o ON o.id = v.o_id
                                 WHERE v.id = $1 AND o.client_id = ANY (public.fc_scope_client_ids()))'
           INTO v_in_scope USING p_ov_id;
    END IF;
    IF v_mask IS NULL OR v_in_scope IS NOT TRUE THEN
        RAISE EXCEPTION 'Visita não encontrada.' USING ERRCODE = '42501';
    END IF;

    INSERT INTO public.content_reports
           (source, reporter_id, author_id, company_id, ov_id, chat_id, content, reason, comments)
    VALUES (p_source, v_me.user_id, p_author_id, v_me.company_id, p_ov_id, p_chat_id, p_content, p_reason, v_comments)
    ON CONFLICT DO NOTHING
    RETURNING id INTO v_id;
    IF v_id IS NULL THEN
        RETURN false;
    END IF;

    SELECT u.name_short INTO v_name FROM public.users u WHERE u.id = v_me.user_id;
    SELECT u.name_short INTO v_author FROM public.users u WHERE u.id = p_author_id;

    -- user_to_whatsapp fica nulo de propósito: aviso só no sininho.
    INSERT INTO public.users_notifications
           (user_id_to, user_id_from, user_from_name_short, title, body, type, ov_id, company_id, is_read, created_at)
    SELECT u.id, v_me.user_id, v_name, 'Conteúdo denunciado',
           format('%s denunciou %s na visita %s. Motivo: %s.%s Conteúdo: "%s"',
                  COALESCE(v_name, 'Usuário'),
                  CASE p_source WHEN 'AI' THEN 'uma resposta do Assistente'
                       ELSE 'uma mensagem de ' || COALESCE(v_author, 'usuário') END,
                  v_mask, v_reason, COALESCE(' Comentário: ' || v_comments, ''), left(p_content, 400)),
           CASE p_source WHEN 'AI' THEN 'ai_report' ELSE 'chat_report' END,
           p_ov_id, v_me.company_id, false, timezone('America/Sao_Paulo', now())
      FROM public.users u
      LEFT JOIN public.cfg_teams t ON t.id = u.team_id
     WHERE u.status_id = 2
       AND u.id IS DISTINCT FROM p_author_id
       AND (COALESCE(u.is_admin_super, false)
            OR (COALESCE(u.is_admin, false) AND COALESCE(t.company_id, u.company_id) = v_me.company_id));
    RETURN true;
END;
$$;

-- ── Chat: texto e autor vêm do banco ────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_content_report_chat(p_chat_id bigint, p_reason text, p_comments text DEFAULT NULL)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_msg record;
BEGIN
    SELECT c.id, c.ov_id, c.user_id, c.message INTO v_msg
      FROM public.orders_visits_chat c
     WHERE c.id = p_chat_id AND NOT COALESCE(c.is_deleted, false);
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Mensagem não encontrada.' USING ERRCODE = '22023';
    END IF;
    IF v_msg.user_id = (SELECT c.user_id FROM public.fn_users_caller() c) THEN
        RAISE EXCEPTION 'Não é possível denunciar a própria mensagem.' USING ERRCODE = '22023';
    END IF;
    RETURN public.fn_content_report_save('CHAT', v_msg.ov_id, v_msg.id, v_msg.user_id, v_msg.message, p_reason, p_comments);
END;
$$;

-- ── Assistente: a resposta não é gravada no banco, o texto vem do app ───────
CREATE OR REPLACE FUNCTION public.fn_content_report_ai(p_ov_id bigint, p_content text, p_reason text, p_comments text DEFAULT NULL)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    IF NULLIF(btrim(p_content), '') IS NULL THEN
        RAISE EXCEPTION 'Resposta vazia.' USING ERRCODE = '22023';
    END IF;
    RETURN public.fn_content_report_save('AI', p_ov_id, NULL, NULL, left(p_content, 20000), p_reason, p_comments);
END;
$$;

REVOKE ALL ON FUNCTION public.fn_content_report_save(text, bigint, bigint, bigint, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_content_report_chat(bigint, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fn_content_report_ai(bigint, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_content_report_chat(bigint, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.fn_content_report_ai(bigint, text, text, text) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
