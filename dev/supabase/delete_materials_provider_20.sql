-- ==============================================================================
-- Exclusão dos materiais da empresa prestadora 20 (materials.provider_company_id = 20)
-- Rodar no SQL Editor, um passo por vez.
-- ==============================================================================

-- PASSO 1: conferência (não altera nada)
SELECT count(*)                                         AS total,
       count(*) FILTER (WHERE COALESCE(is_deleted, false)) AS ja_excluidos
  FROM public.materials
 WHERE provider_company_id = 20;

SELECT id, code, description, unit, price_unit, is_deleted
  FROM public.materials
 WHERE provider_company_id = 20
 ORDER BY description;

-- Onde esses materiais estão em uso
WITH m AS (SELECT id FROM public.materials WHERE provider_company_id = 20)
SELECT 'orders_visits_assets_materials' AS tabela, count(*) AS linhas FROM public.orders_visits_assets_materials WHERE material_id IN (SELECT id FROM m)
UNION ALL SELECT 'assets_materials',     count(*) FROM public.assets_materials     WHERE material_id IN (SELECT id FROM m)
UNION ALL SELECT 'assets',               count(*) FROM public.assets               WHERE material_id IN (SELECT id FROM m)
UNION ALL SELECT 'carts_materials',      count(*) FROM public.carts_materials      WHERE material_id IN (SELECT id FROM m)
UNION ALL SELECT 'materials_purchases',  count(*) FROM public.materials_purchases  WHERE material_id IN (SELECT id FROM m)
UNION ALL SELECT 'tools',                count(*) FROM public.tools                WHERE material_id IN (SELECT id FROM m)
UNION ALL SELECT 'warehouses_materials', count(*) FROM public.warehouses_materials WHERE material_id IN (SELECT id FROM m)
UNION ALL SELECT 'users_notifications',  count(*) FROM public.users_notifications  WHERE material_id IN (SELECT id FROM m);

-- PASSO 2 (recomendado): exclusão lógica. Some do catálogo, preserva o histórico
-- das visitas e pode ser desfeita.
BEGIN;
UPDATE public.materials
   SET is_deleted = true,
       deleted_at = timezone('America/Sao_Paulo', now()),
       updated_at = timezone('America/Sao_Paulo', now())
 WHERE provider_company_id = 20
   AND COALESCE(is_deleted, false) = false;
-- Confira a quantidade de linhas afetadas. Para desistir, troque COMMIT por ROLLBACK.
COMMIT;

-- ------------------------------------------------------------------------------
-- OPCIONAL: exclusão DEFINITIVA, só dos materiais que não são usados em lugar
-- nenhum. IRREVERSÍVEL: faça backup antes. Remova os /* */ para executar.
-- Termina em ROLLBACK de propósito: confira o resultado e troque por COMMIT.
-- ------------------------------------------------------------------------------
/*
BEGIN;
DELETE FROM public.materials m
 WHERE m.provider_company_id = 20
   AND NOT EXISTS (SELECT 1 FROM public.orders_visits_assets_materials x WHERE x.material_id = m.id)
   AND NOT EXISTS (SELECT 1 FROM public.assets_materials     x WHERE x.material_id = m.id)
   AND NOT EXISTS (SELECT 1 FROM public.assets               x WHERE x.material_id = m.id)
   AND NOT EXISTS (SELECT 1 FROM public.carts_materials      x WHERE x.material_id = m.id)
   AND NOT EXISTS (SELECT 1 FROM public.materials_purchases  x WHERE x.material_id = m.id)
   AND NOT EXISTS (SELECT 1 FROM public.tools                x WHERE x.material_id = m.id)
   AND NOT EXISTS (SELECT 1 FROM public.warehouses_materials x WHERE x.material_id = m.id)
   AND NOT EXISTS (SELECT 1 FROM public.users_notifications  x WHERE x.material_id = m.id)
RETURNING m.id, m.code, m.description;
ROLLBACK;
*/

-- Desfazer a exclusão lógica (atenção: reativa TODOS os excluídos da empresa 20,
-- inclusive os que já estavam excluídos antes do passo 2):
-- UPDATE public.materials SET is_deleted = false, deleted_at = NULL WHERE provider_company_id = 20;
