-- ==============================================================================
-- Migration: 20261246_vehicle_km_contract_on_visit_date.sql
-- O R$/km das linhas de Km era buscado no contrato vigente na data de CRIAÇÃO
-- da linha. Lançar o Km depois do período da visita (ex.: visita de 03/11 a
-- 30/11 lançada em 11/12) dava "sem contrato de R$/km vigente". Agora a data
-- de referência é o início da visita (ov_started_at), com fallback para a
-- criação da visita, da linha e hoje.
-- Só o gatilho before_save muda (CREATE OR REPLACE): vale para linhas novas ou
-- editadas; nada existente é recalculado. O rateio mensal do aluguel continua
-- agrupando por created_at (fora do escopo).
-- Aplicar manualmente no SQL Editor. Idempotente.
-- Reverter: 20261246_vehicle_km_contract_on_visit_date_DOWN.sql
-- ==============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.fc_orders_visits_vehicles_before_save() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
    v_price numeric;
    v_on_date date;
BEGIN
    -- Registro de ociosidade: amount = 1 (mensalidade), value_unit =
    -- aluguel do mês informado no lançamento. Sem odômetro.
    IF NEW.cost_type = 'idle' THEN
        NEW.recorder_start := NULL;
        NEW.recorder_end := NULL;
        NEW.amount := COALESCE(NEW.amount, 1);
        NEW.discount := COALESCE(NEW.discount, 1);
        NEW.value_unit := COALESCE(NEW.value_unit, 0);
        NEW.value_total := ROUND(
            NEW.amount * NEW.value_unit * NEW.discount, 2
        );
        RETURN NEW;
    END IF;

    IF NEW.cost_type IN ('rental', 'variable') THEN
        NEW.recorder_start := NULL;
        NEW.recorder_end := NULL;
        NEW.value_unit := COALESCE(NEW.value_unit, 0);
        NEW.amount := COALESCE(NEW.amount, 0);
        NEW.value_total := ROUND(
            NEW.amount * NEW.value_unit * COALESCE(NEW.discount, 1), 2
        );
        RETURN NEW;
    END IF;

    IF NEW.cost_type = 'rate' THEN
        NEW.amount := COALESCE(NEW.amount, 0);
        NEW.value_unit := ROUND(COALESCE(NEW.value_unit, 0), 2);
        NEW.value_total := ROUND(NEW.amount * NEW.value_unit, 2);
        RETURN NEW;
    END IF;

    -- Data de referência do contrato: início da visita (a visita pode ser
    -- lançada depois do período). Sem início, cai para criação da visita,
    -- criação da linha e hoje.
    v_on_date := COALESCE(
        (
            SELECT COALESCE(ovs.ov_started_at::date, ovs.ov_created_at::date)
            FROM public.orders_visits ovs
            WHERE ovs.id = NEW.ov_id
        ),
        NEW.created_at::date,
        now()::date
    );

    NEW.amount := GREATEST(
        COALESCE(NEW.recorder_end, 0) - COALESCE(NEW.recorder_start, 0),
        0
    );

    SELECT contract.value_unit
      INTO v_price
    FROM public.fc_vehicle_rate_contract(NEW.vehicle_id, v_on_date) contract;

    IF v_price IS NULL THEN
        IF NEW.amount > 0 THEN
            RAISE EXCEPTION 'Veículo (%) sem contrato de R$/km vigente em % — cadastre um contrato antes de informar o Km.',
                COALESCE(
                    (SELECT vehicle.description FROM public.vehicles vehicle WHERE vehicle.id = NEW.vehicle_id),
                    NEW.vehicle_id::text
                ),
                to_char(v_on_date, 'DD/MM/YYYY');
        END IF;
        v_price := 0;
    END IF;

    NEW.value_unit := ROUND(COALESCE(v_price, 0), 2);
    NEW.value_total := ROUND(NEW.amount * NEW.value_unit * COALESCE(NEW.discount, 1), 2);
    RETURN NEW;
END;
$$;

COMMIT;
