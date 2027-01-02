-- ============================================================================
-- Migration: 20261315_community_admin_grant.sql
-- Depende de: 20261259 (travas de perfis e rotas) e 20261308 (Comunidade)
--
-- O administrador da empresa passa a poder dar a permissão `community` aos
-- perfis da PRÓPRIA empresa, em Ajustes > Permissões de Acesso. Até aqui, só o
-- Super Admin dava. Nenhum perfil ganha acesso com esta migration.
--
-- A tela e as travas do banco (fc_route_visible_to_admin) já leem esta marca.
-- A permissão `marketing_posts` (divulgar) continua só com o Super Admin.
--
-- Aplicar manualmente no SQL Editor. Idempotente.
-- Reverter: 20261315_community_admin_grant_DOWN.sql
-- ============================================================================

BEGIN;

DO $$
BEGIN
    UPDATE public.cfg_routes SET is_visible_to_admin = true WHERE route_key = 'community';
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Rota community ausente: aplique a 20261308 antes.';
    END IF;
END $$;

COMMIT;

-- Conferência: as duas colunas devem vir true.
SELECT route_key, is_available, is_visible_to_admin
  FROM public.cfg_routes WHERE route_key = 'community';
