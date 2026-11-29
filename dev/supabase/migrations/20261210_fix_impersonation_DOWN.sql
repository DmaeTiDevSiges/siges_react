-- =============================================================================
-- Reverte a 20261210: tira o acesso do app às funções.
-- NÃO recria as versões anteriores, que não verificavam quem chamava.
-- =============================================================================
REVOKE EXECUTE ON FUNCTION public.generate_impersonation_link(bigint, text, text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.restore_original_password(uuid) FROM authenticated;
