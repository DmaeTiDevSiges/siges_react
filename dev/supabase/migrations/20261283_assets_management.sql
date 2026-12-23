-- ============================================================================
-- Migration: 20261283_assets_management.sql
-- Gestão > Ativos: marcação de falha e de equipamento, permissão e funções de
-- leitura. As tabelas de OS, visitas e ativos são legíveis por qualquer usuário
-- logado ("Universal Access"); por isso as funções conferem a permissão
-- dashboard_assets e limitam aos contratos em que a pessoa é manager/viewer
-- (super admin vê todos).
-- Aplicar no SQL Editor, rodar o _TESTE e reiniciar o container rest.
-- Depois, conceder "ver" aos perfis em Permissões. Idempotente.
-- ============================================================================

BEGIN;

-- 1. Causas que contam como falha.
ALTER TABLE public.cfg_orders_causes_reasons ADD COLUMN IF NOT EXISTS failure_kind text;
ALTER TABLE public.cfg_orders_causes_reasons DROP CONSTRAINT IF EXISTS cfg_orders_causes_reasons_failure_kind_check;
ALTER TABLE public.cfg_orders_causes_reasons ADD CONSTRAINT cfg_orders_causes_reasons_failure_kind_check
    CHECK (failure_kind IN ('corrective', 'other'));
COMMENT ON COLUMN public.cfg_orders_causes_reasons.failure_kind IS
    'Gestão de Ativos: corrective = falha que avalia o reparo da prestadora; other = falha que não avalia; NULL = não é falha.';

-- 2. Tipos de ativo que não são equipamento.
ALTER TABLE public.cfg_assets_types ADD COLUMN IF NOT EXISTS is_equipment boolean NOT NULL DEFAULT true;
COMMENT ON COLUMN public.cfg_assets_types.is_equipment IS
    'Gestão de Ativos: false = fora das falhas e somado à parte nos custos (Diversos, Edificação).';

DO $$
DECLARE v_missing text;
BEGIN
    SELECT string_agg(n, ', ') INTO v_missing
      FROM unnest(ARRAY['CORRETIVA', 'AJUSTES CORRETIVOS', 'VANDALISMO', 'ERRO OPERACAO', 'MATERIAL ESTRANHO']) n
     WHERE NOT EXISTS (SELECT 1 FROM public.cfg_orders_causes_reasons c WHERE upper(btrim(c.description)) = n);
    IF v_missing IS NOT NULL THEN RAISE EXCEPTION 'Causas não encontradas: %', v_missing; END IF;
    SELECT string_agg(n, ', ') INTO v_missing
      FROM unnest(ARRAY['DIVERSOS', 'EDIFICACAO']) n
     WHERE NOT EXISTS (SELECT 1 FROM public.cfg_assets_types t WHERE upper(btrim(t.description)) = n);
    IF v_missing IS NOT NULL THEN RAISE EXCEPTION 'Tipos de ativo não encontrados: %', v_missing; END IF;
END $$;

UPDATE public.cfg_orders_causes_reasons
   SET failure_kind = CASE WHEN upper(btrim(description)) IN ('CORRETIVA', 'AJUSTES CORRETIVOS') THEN 'corrective' ELSE 'other' END
 WHERE upper(btrim(description)) IN ('CORRETIVA', 'AJUSTES CORRETIVOS', 'VANDALISMO', 'ERRO OPERACAO', 'MATERIAL ESTRANHO');
UPDATE public.cfg_assets_types SET is_equipment = false
 WHERE upper(btrim(description)) IN ('DIVERSOS', 'EDIFICACAO');

-- 3. Permissão da aba.
SELECT setval(
    pg_get_serial_sequence('public.cfg_routes', 'id'),
    GREATEST(
        (SELECT COALESCE(MAX(id), 1) FROM public.cfg_routes),
        (SELECT last_value FROM public.cfg_routes_id_seq)
    )
);
INSERT INTO public.cfg_routes (route_key, route_path, description, icon, parent_id, order_index, is_available)
VALUES ('dashboard_assets', '/dashboard_assets', 'Ativos (Gestão - aba Ativos)', 'monitoring',
        (SELECT id FROM public.cfg_routes WHERE route_key = 'orders'), 36, true)
ON CONFLICT (route_key) DO NOTHING;

-- 4. Contratos que quem chama pode ver aqui. Recusa quem não tem a permissão.
--    all_contracts = super admin sem filtro (inclui OS sem contrato).
CREATE OR REPLACE FUNCTION public.fn_assets_management_scope(
    p_contract_ids bigint[],
    OUT all_contracts boolean,
    OUT contract_ids bigint[]
)
LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
    IF NOT public.fc_has_route_permission('dashboard_assets', 'view') THEN
        RAISE EXCEPTION 'Sem permissão para ver a Gestão de Ativos.' USING ERRCODE = '42501';
    END IF;
    IF public.fc_is_admin_super() THEN
        all_contracts := p_contract_ids IS NULL;
        contract_ids := COALESCE(p_contract_ids, '{}');
        RETURN;
    END IF;
    all_contracts := false;
    SELECT COALESCE(array_agg(DISTINCT m.contract_id), '{}') INTO contract_ids
      FROM public.contracts_managers m
     WHERE m.manager_id = (SELECT c.user_id FROM public.fn_users_caller() c LIMIT 1)
       AND lower(m.role) IN ('manager', 'viewer')
       AND NOT COALESCE(m.is_deleted, false)
       AND (p_contract_ids IS NULL OR m.contract_id = ANY (p_contract_ids));
END;
$$;

-- 5. Atendimentos (ativo x visita) do intervalo, já no escopo e classificados.
CREATE OR REPLACE FUNCTION public.fn_assets_management_base(p_start date, p_end date, p_contract_ids bigint[])
RETURNS TABLE (
    asset_id bigint, asset_name text, asset_unit_name text, unit_id bigint, unit_name text, type_name text,
    brand text, is_equipment boolean, order_id bigint, order_mask text, cause text, kind text,
    provider_id bigint, provider_name text, started_at timestamp, ended_at timestamp, cost numeric
)
LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE v_scope record;
BEGIN
    SELECT * INTO v_scope FROM public.fn_assets_management_scope(p_contract_ids);
    RETURN QUERY
    SELECT s.id,
           concat_ws(' · ', NULLIF(concat_ws(' ', NULLIF(btrim(tg.description), ''), NULLIF(btrim(ts.description), '')), ''),
                     concat_ws(' - ', NULLIF(btrim(s.code), ''), NULLIF(btrim(s.description), ''))),
           COALESCE(us.description, '')::text,
           o.unit_id,
           COALESCE(uo.description, '')::text,
           COALESCE(btrim(ty.description), '')::text,
           upper(btrim(COALESCE(s.brand, '')))::text,
           COALESCE(ty.is_equipment, true),
           o.id,
           COALESCE(o.order_mask, o.id::text)::text,
           COALESCE(btrim(c.description), '')::text,
           c.failure_kind,
           o.provider_company_id,
           COALESCE(co.description, '')::text,
           v.ov_started_at,
           GREATEST(v.ov_started_at, v.ov_ended_at),
           CASE WHEN v.ov_costs_status = 'rejected' THEN 0 ELSE COALESCE(a.total_value, 0) END::numeric
      FROM public.orders_visits v
      JOIN public.orders o                ON o.id = v.o_id
      JOIN public.orders_visits_assets a  ON a.ov_id = v.id
      JOIN public.assets s                ON s.id = a.asset_id
      LEFT JOIN public.cfg_assets_types ty          ON ty.id = s.type_id
      LEFT JOIN public.cfg_assets_tags tg           ON tg.id = s.tag_id
      LEFT JOIN public.cfg_assets_tags_subs ts      ON ts.id = s.tag_sub_id
      LEFT JOIN public.units us                     ON us.id = s.unit_id
      LEFT JOIN public.units uo                     ON uo.id = o.unit_id
      LEFT JOIN public.cfg_orders_causes_reasons c  ON c.id = o.cause_reason_id
      LEFT JOIN public.cfg_companies co             ON co.id = o.provider_company_id
     WHERE v.ov_started_at >= p_start AND v.ov_started_at < p_end + 1
       AND NOT COALESCE(v.is_deleted, false) AND NOT COALESCE(v.is_canceled, false)
       AND NOT COALESCE(o.is_deleted, false) AND NOT COALESCE(a.is_deleted, false)
       AND (v_scope.all_contracts OR o.contract_id = ANY (v_scope.contract_ids));
END;
$$;

-- 6. Dados da tela. As falhas vêm desde (período anterior + 90 dias): o app
--    calcula os retornos, inclusive na borda e no período de comparação. E vão
--    até hoje, mesmo com período antigo: um reparo do fim do período pode ter
--    voltado depois dele, e "Precisa de atenção" olha os últimos 90 dias.
--    O custo da falha soma só as visitas do período. Alertas não seguem o período.
CREATE OR REPLACE FUNCTION public.fn_assets_management(p_start date, p_end date, p_contract_ids bigint[] DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_prev   date := p_start - (p_end - p_start + 1);
    v_scope  record;
    v_result jsonb;
BEGIN
    SELECT * INTO v_scope FROM public.fn_assets_management_scope(p_contract_ids);
    WITH base AS MATERIALIZED (
        SELECT * FROM public.fn_assets_management_base(
            v_prev - 90, GREATEST(p_end, timezone('America/Sao_Paulo', now())::date), p_contract_ids)
    ),
    cur AS (SELECT * FROM base WHERE started_at >= p_start AND started_at < p_end + 1),
    fail AS (
        SELECT b.asset_id, min(b.asset_name) AS asset_name, min(b.asset_unit_name) AS unit_name, min(b.type_name) AS type_name,
               min(b.brand) AS brand, b.order_id, min(b.order_mask) AS order_mask, min(b.started_at) AS started_at,
               max(b.ended_at) AS ended_at, min(b.cause) AS cause, min(b.kind) AS kind, min(b.provider_id) AS provider_id,
               min(b.provider_name) AS provider_name,
               COALESCE(sum(b.cost) FILTER (WHERE b.started_at >= p_start AND b.started_at < p_end + 1), 0) AS cost
          FROM base b WHERE b.kind IS NOT NULL AND b.is_equipment
         GROUP BY b.asset_id, b.order_id
    ),
    cst AS (
        SELECT b.asset_id, min(b.asset_name) AS asset_name, b.unit_id, min(b.unit_name) AS unit_name, min(b.type_name) AS type_name,
               min(b.brand) AS brand, bool_and(b.is_equipment) AS is_equipment, sum(b.cost) AS cost
          FROM cur b GROUP BY b.asset_id, b.unit_id
    ),
    alt AS (
        SELECT al.id, al.asset_id, al.description, al.created_at,
               concat_ws(' · ', NULLIF(concat_ws(' ', NULLIF(btrim(tg.description), ''), NULLIF(btrim(ts.description), '')), ''),
                         concat_ws(' - ', NULLIF(btrim(s.code), ''), NULLIF(btrim(s.description), ''))) AS asset_name,
               COALESCE(us.description, '') AS unit_name
          FROM public.assets_alerts al
          JOIN public.assets s ON s.id = al.asset_id AND NOT COALESCE(s.is_deleted, false)
          LEFT JOIN public.cfg_assets_tags tg      ON tg.id = s.tag_id
          LEFT JOIN public.cfg_assets_tags_subs ts ON ts.id = s.tag_sub_id
          LEFT JOIN public.units us                ON us.id = s.unit_id
         WHERE NOT COALESCE(al.is_done, false) AND NOT COALESCE(al.is_deleted, false)
           AND (v_scope.all_contracts
                OR EXISTS (SELECT 1 FROM public.orders_visits_assets a
                             JOIN public.orders_visits v ON v.id = a.ov_id
                             JOIN public.orders o        ON o.id = v.o_id
                            WHERE a.asset_id = al.asset_id AND o.contract_id = ANY (v_scope.contract_ids)
                              AND NOT COALESCE(a.is_deleted, false) AND NOT COALESCE(v.is_deleted, false)
                              AND NOT COALESCE(v.is_canceled, false) AND NOT COALESCE(o.is_deleted, false))
                OR EXISTS (SELECT 1 FROM public.orders o WHERE o.id = al.o_id AND o.contract_id = ANY (v_scope.contract_ids)))
    )
    SELECT jsonb_build_object(
        'failures', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                'assetId', asset_id, 'assetName', asset_name, 'unitName', unit_name, 'typeName', type_name, 'brand', brand,
                'orderId', order_id, 'orderMask', order_mask, 'startedAt', started_at, 'endedAt', ended_at, 'cause', cause,
                'kind', kind, 'providerId', provider_id, 'providerName', provider_name, 'cost', cost
            ) ORDER BY started_at, order_id) FROM fail), '[]'::jsonb),
        'costs', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                'assetId', asset_id, 'assetName', asset_name, 'unitId', unit_id, 'unitName', unit_name, 'typeName', type_name,
                'brand', brand, 'isEquipment', is_equipment, 'cost', cost
            ) ORDER BY cost DESC, asset_id) FROM cst), '[]'::jsonb),
        'alerts', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                'id', id, 'assetId', asset_id, 'assetName', asset_name, 'unitName', unit_name,
                'description', COALESCE(description, ''), 'createdAt', created_at
            ) ORDER BY created_at, id) FROM alt), '[]'::jsonb),
        'previousCost', (SELECT COALESCE(sum(cost), 0) FROM base WHERE started_at >= v_prev AND started_at < p_start),
        'ordersWithoutCause', (SELECT count(DISTINCT order_id) FROM cur WHERE is_equipment AND upper(cause) IN ('', '(DESCONHECIDA)'))
    ) INTO v_result;
    RETURN v_result;
END;
$$;

-- 7. OS que formaram um total da tela (no máximo 200; total = contagem completa).
CREATE OR REPLACE FUNCTION public.fn_assets_management_orders(
    p_start date, p_end date, p_contract_ids bigint[], p_group text, p_key text
)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE v_result jsonb;
BEGIN
    IF p_group IS NULL OR p_group NOT IN ('all', 'asset', 'unit', 'type', 'brand', 'equipment', 'other', 'no_cause') THEN
        RAISE EXCEPTION 'Agrupamento inválido.';
    END IF;
    WITH ord AS (
        SELECT b.order_id, min(b.order_mask) AS order_mask, min(b.started_at) AS started_at,
               CASE WHEN count(DISTINCT b.asset_id) = 1 THEN min(b.asset_name)
                    ELSE count(DISTINCT b.asset_id) || ' ativos' END AS asset_name,
               min(b.unit_name) AS unit_name, min(b.cause) AS cause, sum(b.cost) AS cost
          FROM public.fn_assets_management_base(p_start, p_end, p_contract_ids) b
         WHERE CASE p_group
                   WHEN 'all'      THEN true
                   WHEN 'equipment' THEN b.is_equipment
                   WHEN 'other'    THEN NOT b.is_equipment
                   WHEN 'no_cause' THEN b.is_equipment AND upper(b.cause) IN ('', '(DESCONHECIDA)')
                   WHEN 'asset'    THEN b.is_equipment AND b.asset_id::text = p_key
                   WHEN 'unit'     THEN b.is_equipment AND COALESCE(b.unit_id::text, '') = COALESCE(p_key, '')
                   WHEN 'type'     THEN b.is_equipment AND b.type_name = COALESCE(p_key, '')
                   WHEN 'brand'    THEN b.is_equipment AND b.brand = COALESCE(p_key, '')
               END
         GROUP BY b.order_id
    )
    SELECT jsonb_build_object(
        'total', (SELECT count(*) FROM ord),
        'items', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                'orderId', order_id, 'orderMask', order_mask, 'startedAt', started_at, 'assetName', asset_name,
                'unitName', unit_name, 'cause', cause, 'cost', cost) ORDER BY started_at DESC, order_id DESC)
            FROM (SELECT * FROM ord ORDER BY started_at DESC, order_id DESC LIMIT 200) t), '[]'::jsonb)
    ) INTO v_result;
    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_assets_management_scope(bigint[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fn_assets_management_base(date, date, bigint[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fn_assets_management(date, date, bigint[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fn_assets_management_orders(date, date, bigint[], text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_assets_management_scope(bigint[]) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.fn_assets_management_base(date, date, bigint[]) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.fn_assets_management(date, date, bigint[]) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.fn_assets_management_orders(date, date, bigint[], text, text) TO authenticated, service_role;

COMMIT;

-- Conferência (5 causas e ao menos 2 tipos):
--   SELECT description, failure_kind FROM public.cfg_orders_causes_reasons WHERE failure_kind IS NOT NULL;
--   SELECT description FROM public.cfg_assets_types WHERE NOT is_equipment;
