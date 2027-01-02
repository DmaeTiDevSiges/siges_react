-- ============================================================================
-- Reverte a 20261315: só o Super Admin volta a dar a permissão `community`.
-- Os perfis que já receberam a permissão continuam com ela.
-- ============================================================================
BEGIN;
UPDATE public.cfg_routes SET is_visible_to_admin = false WHERE route_key = 'community';
COMMIT;
