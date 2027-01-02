-- Teste da 20261323. Só leitura. Sucesso = nenhum erro.
DO $t$
DECLARE
    v_stats jsonb := public.fn_orders_dashboard_stats();
    v_periods bigint;
    v_sectors bigint;
BEGIN
    IF NOT (v_stats -> 'ssCounts') ? 'fifteenDays' THEN
        RAISE EXCEPTION 'TESTE falhou: ssCounts sem a chave fifteenDays';
    END IF;
    SELECT sum(value::bigint) INTO v_periods FROM jsonb_each_text(v_stats -> 'ssCounts');
    SELECT COALESCE(sum((s ->> 'count')::bigint), 0) INTO v_sectors
    FROM jsonb_array_elements(v_stats -> 'ssSectorCounts') AS s;
    -- SS sem data de pedido entra nos setores e em nenhum período.
    IF v_periods > v_sectors THEN
        RAISE EXCEPTION 'TESTE falhou: períodos somam %, setores somam %', v_periods, v_sectors;
    END IF;
    RAISE NOTICE 'OK: períodos %, setores %', v_periods, v_sectors;
END
$t$;
