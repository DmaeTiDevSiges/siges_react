-- ==============================================================================
-- Migration: 20261246_vehicle_km_contract_on_visit_date_DOWN.sql
-- Volta a data de referência para a criação da linha (versão da 20261245).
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

    v_on_date := COALESCE(
        NEW.created_at::date,
        (
            SELECT ovs.ov_created_at::date
            FROM public.orders_visits ovs
            WHERE ovs.id = NEW.ov_id
        ),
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
