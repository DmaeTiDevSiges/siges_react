-- ==============================================================================
-- Script de manutenção: apagar TODOS os orçamentos e reiniciar os ids em 1
-- Rodar manualmente no SQL Editor do Supabase. NÃO é migration.
--
-- IRREVERSÍVEL: apaga todos os orçamentos de todas as OS, com os anexos
-- registrados. Se quiser guardar uma cópia, rode antes o bloco 0 (backup).
--
-- O que faz:
--   1. Esvazia orders_budgets_documents e orders_budgets e reinicia os ids das
--      duas em 1 (TRUNCATE ... RESTART IDENTITY; não dispara os gatilhos de
--      guarda, que barram DELETE).
--   2. Apaga as notificações de orçamento (users_notifications.type
--      'Orçamento em Análise' / 'Orçamento Final Alterado' / 'Orçamento Aprovado'
--      / 'Orçamento Rejeitado').
--   3. Apaga a auditoria das duas tabelas (audits_logs), se estiverem auditadas.
--   A estrutura (tabelas, funções, telas e permissões em cfg_routes) é MANTIDA:
--   a funcionalidade continua disponível, só sem dados.
--
-- Arquivos no R2: o SQL não alcança o bucket. Rode ANTES o script
--   npm run r2:purge-budgets            (relatório: lista o que será apagado)
--   npm run r2:purge-budgets -- --apply (apaga)
-- Ele acha os anexos pelo caminho companies/<n>/orders/<n>/budgets/<n>/
-- (inclusive os que nunca chegaram a ser registrados e as cópias em trash/),
-- então não depende destas tabelas. O bloco 0b abaixo lista os caminhos
-- registrados, para conferir com o relatório.
-- ==============================================================================

-- ── 0) Backup opcional (descomente para guardar uma cópia antes) ─────────────
-- CREATE TABLE IF NOT EXISTS backup_orders_budgets_20261222 AS TABLE public.orders_budgets;
-- CREATE TABLE IF NOT EXISTS backup_orders_budgets_documents_20261222 AS TABLE public.orders_budgets_documents;

-- ── 0b) Anexos registrados (conferência com o relatório do R2) ───────────────
-- SELECT file_path || '/' || file_name AS r2_key, is_deleted
--   FROM public.orders_budgets_documents
--  ORDER BY id;

-- ── Contagem antes (para conferir) ──────────────────────────────────────────
SELECT
    (SELECT count(*) FROM public.orders_budgets)           AS orcamentos,
    (SELECT count(*) FROM public.orders_budgets_documents) AS anexos,
    (SELECT count(*) FROM public.users_notifications
      WHERE type IN ('Orçamento em Análise', 'Orçamento Final Alterado',
                     'Orçamento Aprovado', 'Orçamento Rejeitado'))  AS notificacoes,
    (SELECT count(*) FROM public.audits_logs
      WHERE table_name IN ('orders_budgets', 'orders_budgets_documents')) AS auditoria;

-- Outras tabelas que apontam para orçamentos (esperado: só
-- orders_budgets_documents → orders_budgets). Se aparecer outra, o TRUNCATE
-- abaixo falha e nada é apagado: avalie antes de incluí-la.
SELECT conrelid::regclass AS tabela, conname AS restricao, confrelid::regclass AS aponta_para
  FROM pg_constraint
 WHERE contype = 'f'
   AND confrelid IN ('public.orders_budgets'::regclass, 'public.orders_budgets_documents'::regclass);

-- ── 1-3) Limpeza ────────────────────────────────────────────────────────────
BEGIN;

TRUNCATE TABLE public.orders_budgets_documents, public.orders_budgets RESTART IDENTITY;

DELETE FROM public.users_notifications
 WHERE type IN ('Orçamento em Análise', 'Orçamento Final Alterado',
                'Orçamento Aprovado', 'Orçamento Rejeitado');

DELETE FROM public.audits_logs
 WHERE table_name IN ('orders_budgets', 'orders_budgets_documents');

COMMIT;

-- ── Conferência depois ──────────────────────────────────────────────────────
-- Esperado: zeros.
SELECT
    (SELECT count(*) FROM public.orders_budgets)           AS orcamentos,
    (SELECT count(*) FROM public.orders_budgets_documents) AS anexos,
    (SELECT count(*) FROM public.users_notifications
      WHERE type IN ('Orçamento em Análise', 'Orçamento Final Alterado',
                     'Orçamento Aprovado', 'Orçamento Rejeitado'))  AS notificacoes,
    (SELECT count(*) FROM public.audits_logs
      WHERE table_name IN ('orders_budgets', 'orders_budgets_documents')) AS auditoria;

-- Sequências dos ids: last_value vazio (NULL) = o próximo id será start_value (1).
SELECT s.sequencename, s.start_value, s.last_value
  FROM pg_sequences s
 WHERE s.schemaname = 'public'
   AND 'public.' || s.sequencename IN (pg_get_serial_sequence('public.orders_budgets', 'id'),
                                       pg_get_serial_sequence('public.orders_budgets_documents', 'id'));
