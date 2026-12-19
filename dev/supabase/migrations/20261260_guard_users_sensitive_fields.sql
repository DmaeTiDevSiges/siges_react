-- ============================================================================
-- Migration: 20261260_guard_users_sensitive_fields.sql
-- Aplicar manualmente no SQL Editor do Supabase, depois da 20261259.
--
-- Problema (revisão de segurança de 19/12/2026):
--   A policy users_update (20261113) deixa cada usuário gravar a PRÓPRIA linha,
--   e as travas existentes só cuidam de is_admin/is_admin_super,
--   is_team_leader/team_id/vehicle_id e da empresa (20261256). Ficavam livres:
--     * profile_id  — qualquer usuário se dava o perfil de administrador
--                     (fc_has_route_permission lê o perfil da linha);
--     * department_id, status_id — escopo por cliente e reativação de conta;
--     * email, uuid — trocar o próprio e-mail para o de outra pessoa fazia o
--                     token do Hermes (que leva users.email) passar como "própria
--                     linha" da vítima em fn_users_can_write; e o login sincroniza
--                     users.uuid pelo e-mail;
--     * INSERT      — users_insert aceita uuid = auth.uid(): dava para criar uma
--                     segunda linha própria já com perfil e departamento.
--   Além disso, um administrador de empresa (is_admin) alterava a linha de um
--   super admin (fn_users_can_write libera admin em qualquer linha).
--
-- Regras novas (trigger BEFORE INSERT/UPDATE; super admin e chamadas sem
-- usuário — SQL Editor, service_role, n8n, handle_new_user — não são afetados):
--   PRÓPRIA LINHA  — quem não é super admin não muda o próprio profile_id,
--                    department_id nem status_id. (O app reenvia
--                    os mesmos valores ao salvar o perfil: comparação com
--                    IS DISTINCT FROM, então continua funcionando.)
--   OUTRA LINHA    — profile_id, department_id e status_id: administrador, ou
--                    quem tem a permissão de editar usuários (rota 'users').
--                    Fora o super admin, o perfil novo tem de ser da empresa de
--                    quem grava.
--   E-MAIL         — só administrador muda o e-mail de outra linha. Na própria,
--                    só para o e-mail do login (sincronização).
--   UUID           — só a sincronização do login: a linha tem o e-mail do login
--                    e o uuid novo é o do próprio login. (usersService.signIn)
--   LINHA DE SUPER ADMIN — só super admin altera esses campos nela.
--   INSERT         — quem não é administrador só cria a própria linha e sem
--                    perfil, departamento ou empresa.
--   EMPRESA        — continua com a regra da 20261256 (empresa EFETIVA: a da
--                    equipe; sem equipe, users.company_id). Não comparo a coluna
--                    crua aqui porque o app reenvia a empresa da equipe em
--                    users.company_id ao salvar o perfil.
--
-- FORA DESTA MIGRATION (precisa mudar o app antes): is_ov_in_progress e
-- ov_id_in_progress continuam graváveis pelo próprio usuário, porque o app os
-- grava direto (updateUserAvailability). Eles dão can_manage_peers em
-- fn_users_caller. A correção é passar essa gravação para as funções de visita.
--
-- Idempotente. Reverter: 20261260_guard_users_sensitive_fields_DOWN.sql
-- Teste: 20261260_guard_users_sensitive_fields_TESTE.sql
-- ============================================================================

BEGIN;

DO $$
BEGIN
    IF to_regprocedure('public.fn_users_caller()') IS NULL
       OR to_regprocedure('public.fc_has_route_permission(character varying, character varying)') IS NULL THEN
        RAISE EXCEPTION 'Estrutura base ausente: fn_users_caller ou fc_has_route_permission';
    END IF;
END $$;

CREATE OR REPLACE FUNCTION public.fn_guard_users_sensitive_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid        uuid := auth.uid();
    v_jwt_email  text := lower(COALESCE(auth.jwt() ->> 'email', ''));
    v_caller     RECORD;
    v_is_admin   boolean;
    v_own        boolean;
    v_can_users  boolean;
BEGIN
    IF v_uid IS NULL THEN
        RETURN NEW;  -- SQL Editor / service_role / n8n / handle_new_user
    END IF;

    SELECT * INTO v_caller FROM public.fn_users_caller();
    IF COALESCE(v_caller.is_admin_super, false) THEN
        RETURN NEW;
    END IF;
    v_is_admin := COALESCE(v_caller.is_admin, false);

    -- ── INSERT ─────────────────────────────────────────────────────────────
    IF TG_OP = 'INSERT' THEN
        IF NOT v_is_admin AND (
               NEW.uuid IS DISTINCT FROM v_uid
            OR NEW.profile_id IS NOT NULL
            OR NEW.department_id IS NOT NULL
            OR NEW.company_id IS NOT NULL) THEN
            RAISE EXCEPTION 'Somente administrador pode cadastrar usuário com perfil, departamento ou empresa.'
                USING ERRCODE = '42501';
        END IF;
        IF v_is_admin AND NEW.profile_id IS NOT NULL AND NOT EXISTS (
               SELECT 1 FROM public.cfg_profiles p
                WHERE p.id = NEW.profile_id AND p.company_id = v_caller.company_id) THEN
            RAISE EXCEPTION 'O perfil escolhido não é da sua empresa.' USING ERRCODE = '42501';
        END IF;
        RETURN NEW;
    END IF;

    -- ── UPDATE ─────────────────────────────────────────────────────────────
    -- Linha de super admin: só super admin mexe nos campos sensíveis.
    IF COALESCE(OLD.is_admin_super, false) AND (
           NEW.profile_id    IS DISTINCT FROM OLD.profile_id
        OR NEW.department_id IS DISTINCT FROM OLD.department_id
        OR NEW.status_id     IS DISTINCT FROM OLD.status_id
        OR NEW.email         IS DISTINCT FROM OLD.email
        OR NEW.uuid          IS DISTINCT FROM OLD.uuid) THEN
        RAISE EXCEPTION 'Somente super administrador pode alterar os dados de acesso de um super administrador.'
            USING ERRCODE = '42501';
    END IF;

    v_own := OLD.uuid = v_uid OR NEW.uuid = v_uid
             OR (v_jwt_email <> '' AND lower(COALESCE(OLD.email, '')) = v_jwt_email);

    -- uuid: só a sincronização do login (usersService.signIn).
    IF NEW.uuid IS DISTINCT FROM OLD.uuid THEN
        IF NOT (NEW.uuid = v_uid
                AND v_jwt_email <> ''
                AND lower(COALESCE(OLD.email, '')) = v_jwt_email
                AND lower(COALESCE(NEW.email, '')) = v_jwt_email) THEN
            RAISE EXCEPTION 'O identificador de login do usuário não pode ser alterado.' USING ERRCODE = '42501';
        END IF;
    END IF;

    -- e-mail: na própria linha, só para o e-mail do login; em outra, só administrador.
    IF NEW.email IS DISTINCT FROM OLD.email THEN
        IF v_own THEN
            IF NOT (v_jwt_email <> '' AND lower(COALESCE(NEW.email, '')) = v_jwt_email) THEN
                RAISE EXCEPTION 'Para mudar o próprio e-mail, use a troca de e-mail do login.' USING ERRCODE = '42501';
            END IF;
        ELSIF NOT v_is_admin THEN
            RAISE EXCEPTION 'Somente administrador pode alterar o e-mail de um usuário.' USING ERRCODE = '42501';
        END IF;
    END IF;

    IF NEW.profile_id    IS NOT DISTINCT FROM OLD.profile_id
       AND NEW.department_id IS NOT DISTINCT FROM OLD.department_id
       AND NEW.status_id     IS NOT DISTINCT FROM OLD.status_id THEN
        RETURN NEW;
    END IF;

    -- Própria linha: nada de perfil, departamento ou situação.
    IF v_own THEN
        RAISE EXCEPTION 'Você não pode alterar o próprio perfil, departamento ou situação.'
            USING ERRCODE = '42501';
    END IF;

    -- Outra linha: administrador ou permissão de editar usuários.
    v_can_users := v_is_admin OR public.fc_has_route_permission('users', 'edit');
    IF NOT v_can_users THEN
        RAISE EXCEPTION 'Somente administrador ou quem pode editar usuários altera perfil, departamento ou situação.'
            USING ERRCODE = '42501';
    END IF;
    IF NEW.profile_id IS DISTINCT FROM OLD.profile_id AND NEW.profile_id IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM public.cfg_profiles p
                        WHERE p.id = NEW.profile_id AND p.company_id = v_caller.company_id) THEN
        RAISE EXCEPTION 'O perfil escolhido não é da sua empresa.' USING ERRCODE = '42501';
    END IF;

    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_guard_users_sensitive_fields() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_users_sensitive_fields ON public.users;
CREATE TRIGGER trg_guard_users_sensitive_fields
    BEFORE INSERT OR UPDATE ON public.users
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_users_sensitive_fields();

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Conferência (rode depois): deve listar trg_guard_users_sensitive_fields.
SELECT tgname FROM pg_trigger
 WHERE tgrelid = 'public.users'::regclass AND NOT tgisinternal AND tgname LIKE 'trg_guard_users_%'
 ORDER BY 1;
