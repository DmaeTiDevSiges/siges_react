-- ============================================================================
-- Migration: 20261294_users_access_block.sql
-- Aplicar manualmente no SQL Editor do Supabase, depois da 20261293.
--
-- Problema: inativar um usuário (status_id = 3) não tirava o acesso dele.
--
-- O que muda:
--   * Inativar, em qualquer tela ou rotina, bloqueia o login (auth.users.banned_until):
--     o serviço de login recusa a entrada, a renovação da sessão e os links de senha.
--     Reativar (ou pôr em análise) libera.
--   * Quem está com visita em andamento não pode ser inativado.
--   * Quem JÁ está inativo NÃO é bloqueado por esta migration. Para listar:
--         SELECT * FROM public.fn_users_access_apply(true) ORDER BY company, name;
--     Para bloquear os que aparecem como BLOQUEAR:
--         SELECT * FROM public.fn_users_access_apply(false);
--
-- A data usada é 2999-12-31, nunca 'infinity': o serviço de login não lê 'infinity'.
-- Só essa data é limpa ao reativar; bloqueio feito por outro motivo é preservado.
--
-- Idempotente. Reverter: 20261294_users_access_block_DOWN.sql
-- Teste: 20261294_users_access_block_TESTE.sql
-- ============================================================================

BEGIN;

DO $$
BEGIN
    IF to_regprocedure('public.fn_users_review_inactivate(bigint)') IS NULL THEN
        RAISE EXCEPTION 'Estrutura base ausente: aplique antes a 20261292 e a 20261293';
    END IF;
END $$;

-- ── 1) Em visita não é inativado ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_users_access_guard_visit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    IF COALESCE(NEW.is_ov_in_progress, false) OR COALESCE(NEW.ov_id_in_progress, 0) > 0 THEN
        RAISE EXCEPTION 'A pessoa está com uma visita em andamento e não pode ser inativada.' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_users_access_guard_visit ON public.users;
CREATE TRIGGER trg_users_access_guard_visit
    BEFORE UPDATE OF status_id ON public.users
    FOR EACH ROW WHEN (NEW.status_id = 3 AND OLD.status_id IS DISTINCT FROM 3)
    EXECUTE FUNCTION public.fn_users_access_guard_visit();

-- ── 2) Situação → bloqueio do login ──────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_users_access_sync()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    c_block constant timestamptz := '2999-12-31 00:00:00+00';
BEGIN
    IF NEW.status_id = 3 THEN
        UPDATE auth.users a
           SET banned_until = c_block
         WHERE a.id = NEW.uuid
           AND (a.banned_until IS NULL OR a.banned_until <= now())
           -- Outro cadastro não inativo com o mesmo login: a pessoa continua entrando por ele.
           AND NOT EXISTS (SELECT 1 FROM public.users o
                            WHERE o.uuid = NEW.uuid AND o.id <> NEW.id AND o.status_id IS DISTINCT FROM 3);
    ELSIF TG_OP = 'UPDATE' AND OLD.status_id = 3 THEN
        UPDATE auth.users a
           SET banned_until = NULL
         WHERE a.id IN (OLD.uuid, NEW.uuid)
           AND a.banned_until = c_block;
    END IF;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_users_access_sync_insert ON public.users;
CREATE TRIGGER trg_users_access_sync_insert
    AFTER INSERT ON public.users
    FOR EACH ROW WHEN (NEW.status_id = 3)
    EXECUTE FUNCTION public.fn_users_access_sync();

DROP TRIGGER IF EXISTS trg_users_access_sync ON public.users;
CREATE TRIGGER trg_users_access_sync
    AFTER UPDATE OF status_id, uuid ON public.users
    FOR EACH ROW WHEN (OLD.status_id IS DISTINCT FROM NEW.status_id OR OLD.uuid IS DISTINCT FROM NEW.uuid)
    EXECUTE FUNCTION public.fn_users_access_sync();

-- ── 3) Inativos de antes: listar e, só quando mandado, bloquear ──────────────
CREATE OR REPLACE FUNCTION public.fn_users_access_apply(p_simulate boolean DEFAULT true)
RETURNS TABLE (
    user_id         bigint,
    name            text,
    company         text,
    is_admin        boolean,
    is_admin_super  boolean,
    last_sign_in_at timestamptz,
    last_online_at  timestamptz,
    action          text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_ids bigint[];
BEGIN
    SELECT array_agg(u.id) INTO v_ids
      FROM public.users u
      JOIN auth.users a ON a.id = u.uuid
     WHERE u.status_id = 3
       AND (a.banned_until IS NULL OR a.banned_until <= now())
       AND NOT COALESCE(u.is_ov_in_progress, false) AND COALESCE(u.ov_id_in_progress, 0) = 0
       AND NOT EXISTS (SELECT 1 FROM public.users o
                        WHERE o.uuid = u.uuid AND o.id <> u.id AND o.status_id IS DISTINCT FROM 3);

    RETURN QUERY
    SELECT u.id,
           COALESCE(u.name_full, u.name_short, u.email)::text,
           c.description::text,
           COALESCE(u.is_admin, false),
           COALESCE(u.is_admin_super, false),
           a.last_sign_in_at,
           tr.last_online_at AT TIME ZONE 'America/Sao_Paulo',
           CASE
               WHEN u.id = ANY (COALESCE(v_ids, '{}'::bigint[])) THEN 'BLOQUEAR'
               WHEN a.id IS NULL THEN 'SEM LOGIN'
               WHEN a.banned_until > now() THEN 'JÁ BLOQUEADO'
               WHEN COALESCE(u.is_ov_in_progress, false) OR COALESCE(u.ov_id_in_progress, 0) > 0 THEN 'EM VISITA'
               ELSE 'OUTRO CADASTRO ATIVO'
           END
      FROM public.users u
      LEFT JOIN auth.users a ON a.id = u.uuid
      LEFT JOIN public.cfg_teams t ON t.id = u.team_id
      LEFT JOIN public.cfg_companies c ON c.id = COALESCE(t.company_id, u.company_id)
      LEFT JOIN public.users_tracker tr ON tr.user_id = u.id
     WHERE u.status_id = 3
     ORDER BY 3, 2;

    IF p_simulate IS FALSE THEN
        UPDATE auth.users a
           SET banned_until = '2999-12-31 00:00:00+00'
          FROM public.users u
         WHERE u.id = ANY (v_ids) AND a.id = u.uuid;
    END IF;
END;
$$;

-- ── 4) Permissões: nada disto é chamado pelo app ─────────────────────────────
REVOKE ALL ON FUNCTION public.fn_users_access_guard_visit() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_users_access_sync() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_users_access_apply(boolean) FROM PUBLIC, anon, authenticated;

COMMIT;
