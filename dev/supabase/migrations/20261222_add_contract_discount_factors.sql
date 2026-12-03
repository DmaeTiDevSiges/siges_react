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
                      AND column_name = 'discount_services_factor') THEN
        ALTER TABLE public.contracts
            ADD COLUMN discount_services_factor numeric NOT NULL DEFAULT 1
                CONSTRAINT contracts_discount_services_factor_ck CHECK (discount_services_factor > 0);

        UPDATE public.contracts c
           SET discount_services_factor = s.factor
          FROM (SELECT contract_id, min(COALESCE(discount, 1)) AS factor
                  FROM public.contracts_services
                 WHERE NOT COALESCE(is_deleted, false)
                 GROUP BY contract_id
                HAVING count(DISTINCT COALESCE(discount, 1)) = 1) s
         WHERE c.id = s.contract_id AND s.factor > 0 AND s.factor <> 1;
    END IF;
END $$;

ALTER TABLE public.contracts
    ADD COLUMN IF NOT EXISTS discount_materials_factor numeric NOT NULL DEFAULT 1
        CONSTRAINT contracts_discount_materials_factor_ck CHECK (discount_materials_factor > 0),
    ADD COLUMN IF NOT EXISTS discount_km_factor numeric NOT NULL DEFAULT 1
        CONSTRAINT contracts_discount_km_factor_ck CHECK (discount_km_factor > 0);

-- Serviço novo no contrato nasce com o A/D do contrato.
CREATE OR REPLACE FUNCTION public.fc_contracts_services_discount_from_contract() RETURNS trigger
    LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
    NEW.discount := COALESCE(
        (SELECT discount_services_factor FROM public.contracts WHERE id = NEW.contract_id), 1);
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
       SET discount = NEW.discount_services_factor,
           value_total = COALESCE(amount, 0) * COALESCE(value_unit, 0) * NEW.discount_services_factor
     WHERE contract_id = NEW.id;
    RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_contracts_discount_services_propagate ON public.contracts;
CREATE TRIGGER trg_contracts_discount_services_propagate
    AFTER UPDATE OF discount_services_factor ON public.contracts
    FOR EACH ROW WHEN (NEW.discount_services_factor IS DISTINCT FROM OLD.discount_services_factor)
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
