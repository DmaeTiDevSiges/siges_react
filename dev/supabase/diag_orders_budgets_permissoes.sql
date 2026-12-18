-- Diagnóstico (somente leitura): quem pode virar aprovador de orçamento ou trocar de empresa.
-- Ver docs/superpowers/specs/2026-12-17-orcamentos-os-design.md, seção 5 ("Limite conhecido").
-- Rodar no SQL Editor e devolver o resultado inteiro.
SELECT 'politica' AS tipo, tablename AS tabela, policyname AS nome, cmd AS acao,
       array_to_string(roles, ',') AS papeis,
       left(coalesce(qual, '') || ' | ' || coalesce(with_check, ''), 300) AS detalhe
  FROM pg_policies
 WHERE schemaname = 'public' AND tablename IN ('contracts_managers', 'users', 'cfg_teams')
UNION ALL
SELECT 'rls', c.relname, NULL, NULL, NULL,
       CASE WHEN c.relrowsecurity THEN 'ligada' ELSE 'DESLIGADA' END
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE n.nspname = 'public' AND c.relname IN ('contracts_managers', 'users', 'cfg_teams')
UNION ALL
SELECT 'privilegio', table_name, NULL, string_agg(DISTINCT privilege_type, ',' ORDER BY privilege_type), grantee, NULL
  FROM information_schema.role_table_grants
 WHERE table_schema = 'public' AND table_name IN ('contracts_managers', 'users', 'cfg_teams')
   AND grantee IN ('anon', 'authenticated')
 GROUP BY table_name, grantee
UNION ALL
SELECT 'gatilho', event_object_table, trigger_name, string_agg(event_manipulation, ',' ORDER BY event_manipulation), action_timing, action_statement
  FROM information_schema.triggers
 WHERE event_object_schema = 'public' AND event_object_table IN ('contracts_managers', 'users', 'cfg_teams')
 GROUP BY event_object_table, trigger_name, action_timing, action_statement
ORDER BY 1, 2, 3;
