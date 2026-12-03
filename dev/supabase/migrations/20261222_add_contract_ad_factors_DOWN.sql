-- Reverte a 20261222 (os discount já propagados nos serviços do contrato permanecem).
BEGIN;
DROP TRIGGER IF EXISTS trg_block_filed_discount ON public.orders_visits_services;
DROP TRIGGER IF EXISTS trg_block_filed_discount ON public.orders_visits_assets_materials;
DROP TRIGGER IF EXISTS trg_block_filed_discount ON public.orders_visits_vehicles;
DROP TRIGGER IF EXISTS trg_contracts_ad_services_propagate ON public.contracts;
DROP TRIGGER IF EXISTS trg_contracts_services_ad_from_contract ON public.contracts_services;
DROP FUNCTION IF EXISTS public.fc_block_filed_visit_discount();
DROP FUNCTION IF EXISTS public.fc_contracts_ad_services_propagate();
DROP FUNCTION IF EXISTS public.fc_contracts_services_ad_from_contract();
ALTER TABLE public.contracts
    DROP COLUMN IF EXISTS ad_services_factor,
    DROP COLUMN IF EXISTS ad_materials_factor,
    DROP COLUMN IF EXISTS ad_km_factor;
NOTIFY pgrst, 'reload schema';
COMMIT;
