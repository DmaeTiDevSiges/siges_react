-- Reverte a 20261222 (os discount já propagados nos serviços do contrato permanecem).
BEGIN;
DROP TRIGGER IF EXISTS trg_block_filed_discount ON public.orders_visits_services;
DROP TRIGGER IF EXISTS trg_block_filed_discount ON public.orders_visits_assets_materials;
DROP TRIGGER IF EXISTS trg_block_filed_discount ON public.orders_visits_vehicles;
DROP TRIGGER IF EXISTS trg_contracts_discount_services_propagate ON public.contracts;
DROP TRIGGER IF EXISTS trg_contracts_services_discount_from_contract ON public.contracts_services;
DROP FUNCTION IF EXISTS public.fc_block_filed_visit_discount();
DROP FUNCTION IF EXISTS public.fc_contracts_discount_services_propagate();
DROP FUNCTION IF EXISTS public.fc_contracts_services_discount_from_contract();
ALTER TABLE public.contracts
    DROP COLUMN IF EXISTS discount_factor_services,
    DROP COLUMN IF EXISTS discount_factor_materials,
    DROP COLUMN IF EXISTS discount_factor_odometer;
NOTIFY pgrst, 'reload schema';
COMMIT;
