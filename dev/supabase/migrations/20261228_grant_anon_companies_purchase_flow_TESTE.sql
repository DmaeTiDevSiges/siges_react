-- Teste da 20261228: lê a v_companies como a tela de login. Não grava nada.
BEGIN;
SET LOCAL ROLE anon;
SELECT count(*) AS empresas_visiveis_no_login, count(purchase_flow) AS com_processo FROM public.v_companies;
ROLLBACK;
