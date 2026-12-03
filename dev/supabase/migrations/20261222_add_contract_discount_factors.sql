-- ==============================================================================
-- A/D padrão por contrato (serviços, materiais e Km rodado).
-- Aplicar no SQL Editor ANTES de publicar o app. Idempotente.
-- O último SELECT lista contratos cujos serviços têm A/D divergentes (revisar).
-- ==============================================================================
BEGIN;

-- Colunas + valor inicial (só na criação: reexecutar não sobrescreve ajustes).
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                    WHERE table_schema = 'public' AND table_name = 'contracts'
                      AND column_name = 'discount_factor_services') THEN
        ALTER TABLE public.contracts
            ADD COLUMN discount_factor_services numeric NOT NULL DEFAULT 1
                CONSTRAINT contracts_discount_factor_services_ck CHECK (discount_factor_services > 0);

        UPDATE public.contracts c
           SET discount_factor_services = s.factor
          FROM (SELECT contract_id, min(COALESCE(discount, 1)) AS factor
                  FROM public.contracts_services
                 WHERE NOT COALESCE(is_deleted, false)
                 GROUP BY contract_id
                HAVING count(DISTINCT COALESCE(discount, 1)) = 1) s
         WHERE c.id = s.contract_id AND s.factor > 0 AND s.factor <> 1;
    END IF;
END $$;

-- Quem aplicou a versão com discount_factor_km: renomeia (ou funde, se as duas existirem).
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'contracts'
                  AND column_name = 'discount_factor_km') THEN
        IF EXISTS (SELECT 1 FROM information_schema.columns
                    WHERE table_schema = 'public' AND table_name = 'contracts'
                      AND column_name = 'discount_factor_odometer') THEN
            UPDATE public.contracts SET discount_factor_odometer = discount_factor_km
             WHERE discount_factor_odometer = 1 AND discount_factor_km <> 1;
            ALTER TABLE public.contracts DROP COLUMN discount_factor_km;
        ELSE
            ALTER TABLE public.contracts RENAME COLUMN discount_factor_km TO discount_factor_odometer;
            ALTER TABLE public.contracts
                RENAME CONSTRAINT contracts_discount_factor_km_ck TO contracts_discount_factor_odometer_ck;
        END IF;
    END IF;
END $$;

ALTER TABLE public.contracts
    ADD COLUMN IF NOT EXISTS discount_factor_materials numeric NOT NULL DEFAULT 1
        CONSTRAINT contracts_discount_factor_materials_ck CHECK (discount_factor_materials > 0),
    ADD COLUMN IF NOT EXISTS discount_factor_odometer numeric NOT NULL DEFAULT 1
        CONSTRAINT contracts_discount_factor_odometer_ck CHECK (discount_factor_odometer > 0);

-- Serviço novo no contrato nasce com o A/D do contrato.
CREATE OR REPLACE FUNCTION public.fc_contracts_services_discount_from_contract() RETURNS trigger
    LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
    NEW.discount := COALESCE(
        (SELECT discount_factor_services FROM public.contracts WHERE id = NEW.contract_id), 1);
    NEW.value_total := COALESCE(NEW.amount, 0) * COALESCE(NEW.value_unit, 0) * NEW.discount;
    RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_contracts_services_discount_from_contract ON public.contracts_services;
CREATE TRIGGER trg_contracts_services_discount_from_contract
    BEFORE INSERT ON public.contracts_services
    FOR EACH ROW EXECUTE FUNCTION public.fc_contracts_services_discount_from_contract();

-- Mudou o A/D de serviços no contrato: atualiza todos os serviços dele.
CREATE OR REPLACE FUNCTION public.fc_contracts_discount_services_propagate() RETURNS trigger
    LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
    UPDATE public.contracts_services
       SET discount = NEW.discount_factor_services,
           value_total = COALESCE(amount, 0) * COALESCE(value_unit, 0) * NEW.discount_factor_services
     WHERE contract_id = NEW.id;
    RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_contracts_discount_services_propagate ON public.contracts;
CREATE TRIGGER trg_contracts_discount_services_propagate
    AFTER UPDATE OF discount_factor_services ON public.contracts
    FOR EACH ROW WHEN (NEW.discount_factor_services IS DISTINCT FROM OLD.discount_factor_services)
    EXECUTE FUNCTION public.fc_contracts_discount_services_propagate();

-- Visita arquivada: o A/D dos itens não muda mais.
CREATE OR REPLACE FUNCTION public.fc_block_filed_visit_discount() RETURNS trigger
    LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
    IF NEW.discount IS DISTINCT FROM OLD.discount
       AND EXISTS (SELECT 1 FROM public.orders_visits WHERE id = NEW.ov_id AND ov_is_filed) THEN
        RAISE EXCEPTION 'Visita arquivada: o A/D não pode mais ser alterado.';
    END IF;
    RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_block_filed_discount ON public.orders_visits_services;
CREATE TRIGGER trg_block_filed_discount BEFORE UPDATE ON public.orders_visits_services
    FOR EACH ROW EXECUTE FUNCTION public.fc_block_filed_visit_discount();
DROP TRIGGER IF EXISTS trg_block_filed_discount ON public.orders_visits_assets_materials;
CREATE TRIGGER trg_block_filed_discount BEFORE UPDATE ON public.orders_visits_assets_materials
    FOR EACH ROW EXECUTE FUNCTION public.fc_block_filed_visit_discount();
DROP TRIGGER IF EXISTS trg_block_filed_discount ON public.orders_visits_vehicles;
CREATE TRIGGER trg_block_filed_discount BEFORE UPDATE ON public.orders_visits_vehicles
    FOR EACH ROW EXECUTE FUNCTION public.fc_block_filed_visit_discount();

NOTIFY pgrst, 'reload schema';
COMMIT;

-- Contratos com A/D divergentes entre os serviços (ficaram com 1).
SELECT c.id, c.code, array_agg(DISTINCT COALESCE(s.discount, 1)) AS valores
  FROM public.contracts c
  JOIN public.contracts_services s ON s.contract_id = c.id AND NOT COALESCE(s.is_deleted, false)
 GROUP BY c.id, c.code
HAVING count(DISTINCT COALESCE(s.discount, 1)) > 1
 ORDER BY c.code;
