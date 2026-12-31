-- ============================================================================
-- Migration: 20261302_users_tracker_select_restrict.sql
-- Depende de: 20261111_use_users_tracker_last_location.sql
--
-- Antes: qualquer usuário logado lia a posição de todos em users_tracker
-- (política users_tracker_select com USING (true)).
-- Agora só leem:
--   • a própria pessoa (a linha dela);
--   • quem tem "ver" na rota dashboard_orders_users_tracker (a mesma permissão
--     que mostra o mapa no app) e os super administradores.
--
-- Não muda: gravação da posição e da presença (funções SECURITY DEFINER),
-- avisos de líder sem posição e bloqueio de acesso (idem), service_role.
-- Para quem não tem a permissão, o app só deixa de receber a posição dos outros.
--
-- Aplicar no SQL Editor. Idempotente. Não precisa reiniciar o container rest.
-- Reverter: 20261302_users_tracker_select_restrict_DOWN.sql
--
-- ANTES de aplicar, confira quem continuará vendo o mapa:
--   SELECT p.description AS perfil, count(u.id) AS usuarios
--     FROM public.cfg_routes r
--     JOIN public.cfg_profiles_access pa ON pa.route_id = r.id AND pa.can_view
--     JOIN public.cfg_profiles p ON p.id = pa.profile_id
--     LEFT JOIN public.users u ON u.profile_id = p.id
--    WHERE r.route_key = 'dashboard_orders_users_tracker' AND r.is_available
--    GROUP BY p.description ORDER BY 1;
-- ============================================================================

BEGIN;

-- Sem a rota ativa, só os super administradores veriam o mapa: para e avisa.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.cfg_routes
                    WHERE route_key = 'dashboard_orders_users_tracker' AND is_available) THEN
        RAISE EXCEPTION 'Rota dashboard_orders_users_tracker ausente ou inativa em cfg_routes. Nada foi alterado.';
    END IF;
END $$;

ALTER TABLE public.users_tracker ENABLE ROW LEVEL SECURITY;

-- Políticas se somam: uma antiga com USING (true) anularia a restrição.
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN SELECT policyname FROM pg_policies
              WHERE schemaname = 'public' AND tablename = 'users_tracker' LOOP
        EXECUTE format('DROP POLICY %I ON public.users_tracker', r.policyname);
    END LOOP;
END $$;

-- (SELECT ...) faz o Postgres avaliar a permissão uma vez por consulta, não por linha.
CREATE POLICY users_tracker_select ON public.users_tracker
    FOR SELECT TO authenticated
    USING (
        user_id = (SELECT c.user_id FROM public.fn_users_caller() c)
        OR (SELECT public.fc_has_route_permission('dashboard_orders_users_tracker', 'view'))
    );

REVOKE ALL ON public.users_tracker FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.users_tracker TO authenticated;

COMMIT;

-- Conferência: uma linha só, com a condição nova; anon_le = false.
-- SELECT policyname, cmd, roles, qual,
--        has_table_privilege('anon', 'public.users_tracker', 'SELECT') AS anon_le
--   FROM pg_policies WHERE schemaname = 'public' AND tablename = 'users_tracker';
