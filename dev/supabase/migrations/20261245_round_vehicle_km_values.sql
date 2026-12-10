-- ==============================================================================
-- Migration: 20261245_round_vehicle_km_values.sql
-- Linhas de Km ('odometer' e 'rate', a de Km já rateada): R$/km e total passam
-- a ter 2 casas decimais, para Km x R$/km bater com o valor. Recalcula também
-- os lançamentos antigos (inclusive de visitas aprovadas/arquivadas), a partir
-- da taxa já gravada. Nas linhas 'rate' a soma das visitas pode diferir em
-- centavos do custo do mês (vehicles_rentals_allocations não muda).
-- 'rental', 'variable' e 'idle' não mudam.
-- Valores anteriores ficam em public.bkp_20261245_ovv_values.
-- Aplicar manualmente no SQL Editor. Idempotente.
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

CREATE TABLE IF NOT EXISTS public.bkp_20261245_ovv_values (
    id         bigint PRIMARY KEY,
    ov_id      bigint,
    value_unit numeric,
    value_total numeric,
    saved_at   timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.bkp_20261245_ovv_values ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.bkp_20261245_ovv_values FROM anon, authenticated;

INSERT INTO public.bkp_20261245_ovv_values (id, ov_id, value_unit, value_total)
SELECT id, ov_id, value_unit, value_total
  FROM public.orders_visits_vehicles
 WHERE cost_type IN ('odometer', 'rate')
   AND (value_unit IS DISTINCT FROM ROUND(value_unit, 2)
        OR value_total IS DISTINCT FROM ROUND(amount * ROUND(value_unit, 2)
             * CASE WHEN cost_type = 'rate' THEN 1 ELSE COALESCE(discount, 1) END, 2))
ON CONFLICT (id) DO NOTHING;

-- Libera a guarda do rateio para editar linhas 'rate' (vale só nesta transação).
SELECT set_config('app.vehicle_rental_write', '1', true);

-- O before_save buscaria a taxa no contrato de novo; aqui vale a taxa gravada.
ALTER TABLE public.orders_visits_vehicles DISABLE TRIGGER trg_orders_visits_vehicles_before_save;

UPDATE public.orders_visits_vehicles o
   SET value_unit = ROUND(o.value_unit, 2),
       value_total = ROUND(o.amount * ROUND(o.value_unit, 2)
           * CASE WHEN o.cost_type = 'rate' THEN 1 ELSE COALESCE(o.discount, 1) END, 2)
  FROM public.bkp_20261245_ovv_values b
 WHERE b.id = o.id;

ALTER TABLE public.orders_visits_vehicles ENABLE TRIGGER trg_orders_visits_vehicles_before_save;

COMMIT;

-- Conferência: linhas alteradas e diferença total.
SELECT count(*) AS linhas,
       sum(b.value_total) AS total_antes,
       sum(o.value_total) AS total_depois
  FROM public.bkp_20261245_ovv_values b
  JOIN public.orders_visits_vehicles o ON o.id = b.id;
