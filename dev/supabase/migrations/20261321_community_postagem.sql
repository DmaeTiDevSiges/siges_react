-- ============================================================================
-- Migration: 20261321_community_postagem.sql
-- Depende de: 20261308 a 20261320 (Comunidade). Aplicar DEPOIS da 20261320.
--
-- A Comunidade passa a dizer "postagem" em vez de "publicação" nos avisos e nas mensagens de erro.
-- Troca só a palavra, a partir da versão de cada função que está no banco: regras, permissões e
-- assinaturas não mudam. Avisos já enviados ficam como estão.
--
-- Reaplicar depois uma migration anterior da Comunidade traz "publicação" de volta: rode esta de novo.
--
-- Aplicar manualmente no SQL Editor. Idempotente.
-- Reverter: 20261321_community_postagem_DOWN.sql · Teste: 20261321_community_postagem_TESTE.sql
-- ============================================================================

BEGIN;

DO $do$
DECLARE
    v_function record;
BEGIN
    FOR v_function IN
        SELECT p.oid
          FROM pg_proc p
         WHERE p.pronamespace = 'public'::regnamespace
           AND p.prokind = 'f'
           AND (p.proname LIKE 'fn\_community\_%' OR p.proname LIKE 'fc\_community\_%')
           AND p.prosrc ~ 'ublicação|ublicações'
    LOOP
        EXECUTE replace(replace(pg_get_functiondef(v_function.oid), 'ublicação', 'ostagem'), 'ublicações', 'ostagens');
    END LOOP;
END
$do$;

COMMIT;
