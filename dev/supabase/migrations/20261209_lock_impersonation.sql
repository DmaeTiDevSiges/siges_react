-- =============================================================================
-- Migration: bloqueia o acesso direto à impersonação
-- Date: 2026-12-09
--
-- Problema:
--   * generate_impersonation_link e restore_original_password são SECURITY
--     DEFINER, não verificam quem chama e estavam liberadas para authenticated.
--   * impersonation_password_backup (hashes de senha) tinha política
--     USING (true) e acesso total para authenticated.
--
-- Efeito: só o dono das funções (postgres) e o service_role continuam com
-- acesso. O app não acessa a tabela nem chama as funções direto (usa o n8n).
--
-- NÃO corrige o erro 500 (search_path sem "extensions"). A correção vem
-- depois, junto com a verificação de super admin.
--
-- Idempotente.
-- =============================================================================

BEGIN;

REVOKE EXECUTE ON FUNCTION public.generate_impersonation_link(bigint, text, text)
    FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.restore_original_password(uuid)
    FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS "Universal Access" ON public.impersonation_password_backup;
ALTER TABLE public.impersonation_password_backup ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.impersonation_password_backup
    FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.impersonation_password_backup_id_seq
    FROM PUBLIC, anon, authenticated;

COMMIT;

-- Conferência (rode depois): as quatro colunas devem vir false.
SELECT
    has_function_privilege('authenticated',
        'public.generate_impersonation_link(bigint, text, text)', 'execute') AS gera,
    has_function_privilege('authenticated',
        'public.restore_original_password(uuid)', 'execute') AS restaura,
    has_table_privilege('authenticated',
        'public.impersonation_password_backup', 'select') AS le_backup,
    has_table_privilege('authenticated',
        'public.impersonation_password_backup', 'insert') AS grava_backup;
