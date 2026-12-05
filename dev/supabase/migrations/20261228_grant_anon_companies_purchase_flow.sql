-- ==============================================================================
-- Migration: 20261228_grant_anon_companies_purchase_flow.sql
-- Corrige a 20261226: a lista de empresas da tela de login ficou vazia.
--
-- A v_companies é security_invoker e passou a expor purchase_flow, mas o papel
-- anon só tem SELECT em colunas específicas de cfg_companies (20261112). Sem a
-- coluna nova, a consulta da view inteira é negada antes do login.
-- Aplicar no SQL Editor. Idempotente.
-- ==============================================================================
BEGIN;
GRANT SELECT (purchase_flow) ON public.cfg_companies TO anon;
NOTIFY pgrst, 'reload schema';
COMMIT;
