-- ==============================================================================
-- Migration: 20261284_recorder_required_by_position.sql
-- Leitura do registrador obrigatória conforme a posição do ativo.
-- Desenho: docs/superpowers/specs/2026-12-25-registrador-obrigatorio-design.md
--
-- 1. cfg_assets_tags_subs.requires_recorder (a posição exige a leitura).
-- 2. orders_visits_assets.recorder_waiver_reason (motivo de não informar).
-- 3. v_assets e v_orders_visits_assets com as colunas novas NO FINAL
--    (definições de 20261206; sem DROP).
--
-- ANTES DE APLICAR: conferir se as views do banco vivo ainda são as de 20261206:
--   SELECT pg_get_viewdef('public.v_assets'::regclass, true);
--   SELECT pg_get_viewdef('public.v_orders_visits_assets'::regclass, true);
-- APLICAR ANTES de publicar a versão do app que usa as colunas; depois,
-- reiniciar o container "rest" do Supabase.
-- Idempotente: pode rodar de novo. Para voltar: arquivo _DOWN.
-- ==============================================================================

BEGIN;

ALTER TABLE public.cfg_assets_tags_subs
    ADD COLUMN IF NOT EXISTS requires_recorder boolean NOT NULL DEFAULT false;

ALTER TABLE public.orders_visits_assets
    ADD COLUMN IF NOT EXISTS recorder_waiver_reason text;

CREATE OR REPLACE VIEW public.v_assets WITH (security_invoker = true) AS
 SELECT assets.company_id,
    cfg_companies.description AS company_description,
    cfg_companies_owners.description AS company_owner_description,
    assets.company_owner_id,
    assets.id,
    assets.code,
    assets.description,
    assets.searchable,
    assets.tag_id,
    cfg_assets_tags.description AS tag_description,
    assets.tag_sub_id,
    cfg_assets_tags_subs.description AS tag_sub_description,
    assets.unit_asset_tag_id,
    assets.location,
    assets.unit_id,
    units.code AS unit_code,
    units.description_full AS unit_description,
    assets.status_id,
    cfg_assets_statuses.description AS status_description,
    cfg_assets_statuses.code AS status_code,
    assets.status_at,
    assets.type_id,
    cfg_assets_types.description AS type_description,
    assets.priority_id,
    cfg_assets_priorities.code AS priority_code,
    cfg_assets_priorities.description AS priority_description,
    assets.brand,
    assets.model,
    assets.serial,
    assets.power,
    assets.power_unit,
    assets.voltage,
    assets.voltage_unit,
    assets.amperage,
    assets.amperage_unit,
    assets.poles,
    assets.poles_unit,
    assets.rotation,
    assets.rotation_unit,
    assets.service_factor,
    assets.pressure_max,
    assets.pressure_min,
    assets.pressure_operation,
    assets.pressure_unit,
    assets.flow_rate_max,
    assets.flow_rate_min,
    assets.flow_rate_operation,
    assets.flow_rate_unit,
    assets.rotor_diameter,
    assets.rotor_diameter_unit,
    assets.weight,
    assets.weight_unit,
    assets.coupling_model_id,
    cfg_assets_couplings_models.description AS coupling_model_description,
    assets.comments,
    assets.acquisition_at,
    assets.acquisition_value,
    assets.img_file_path,
    assets.img_file_name,
    assets.img_file_name_thumb,
    assets.version_mode,
    cfg_assets_statuses.color AS status_color,
    assets.client_id,
    clients.name AS client_name,
    assets.material_id,
    materials.code AS material_code,
    materials.description AS material_description,
    materials.unit AS material_unit,
    assets.tag_sub_location_id,
    sub_locations.code AS tag_sub_location_code,
    sub_locations.description AS tag_sub_location_description,
    COALESCE(cfg_assets_tags_subs.requires_recorder, false) AS tag_sub_requires_recorder
   FROM public.assets
     LEFT JOIN public.units ON assets.unit_id = units.id
     LEFT JOIN public.clients ON assets.client_id = clients.id
     LEFT JOIN public.cfg_companies ON assets.company_id = cfg_companies.id
     LEFT JOIN public.cfg_companies cfg_companies_owners ON assets.company_owner_id = cfg_companies_owners.id
     LEFT JOIN public.cfg_assets_tags ON assets.tag_id = cfg_assets_tags.id
     LEFT JOIN public.cfg_assets_tags_subs ON assets.tag_sub_id = cfg_assets_tags_subs.id
     LEFT JOIN public.cfg_assets_statuses ON assets.status_id = cfg_assets_statuses.id
     LEFT JOIN public.cfg_assets_types ON assets.type_id = cfg_assets_types.id
     LEFT JOIN public.cfg_assets_priorities ON assets.priority_id = cfg_assets_priorities.id
     LEFT JOIN public.cfg_assets_couplings_models ON assets.coupling_model_id = cfg_assets_couplings_models.id
     LEFT JOIN public.materials ON assets.material_id = materials.id
     LEFT JOIN public.cfg_assets_tags_subs_locations sub_locations ON assets.tag_sub_location_id = sub_locations.id
  WHERE assets.is_deleted = false;

CREATE OR REPLACE VIEW public.v_orders_visits_assets WITH (security_invoker = true) AS
 SELECT orders_visits_assets.id,
    orders_visits_assets.op_id,
    orders_visits_assets.o_id,
    v_orders.order_mask AS o_mask,
    v_orders.company_id AS o_company_id,
    v_orders.company_img_file_path AS o_company_img_file_path,
    v_orders.company_img_file_name AS o_company_img_file_name,
    v_orders.type_id AS o_type_id,
    orders_visits_assets.ov_id,
    v_orders_visits.ov_mask,
    v_orders_visits.ov_started_at,
    v_orders_visits.ov_ended_at,
    v_orders_visits.o_team_code,
    v_orders_visits.o_team_leader_name_short,
    v_orders_visits.o_type_code,
    v_orders_visits.o_type_sub_code,
    orders_visits_assets.asset_id,
    assets.code,
    assets.description,
    assets.type_id AS asset_type_id,
    orders_visits_assets.is_moved,
    orders_visits_assets.before_unit_id,
    before_units.code AS before_unit_code,
    before_units.description_full AS before_unit_description,
    before_units.latitude AS before_unit_latitude,
    before_units.longitude AS before_unit_longitude,
    orders_visits_assets.before_unit_asset_tag_id,
    orders_visits_assets.before_tag_id,
    before_tags.description AS before_tag_description,
    orders_visits_assets.before_tag_sub_id,
    before_tags_subs.description AS before_tag_sub_description,
    orders_visits_assets.before_status_id,
    before_status.description AS before_status_description,
    before_status.code AS before_status_code,
    before_status.color AS before_status_color,
    orders_visits_assets.before_status_at,
    orders_visits_assets.before_comments,
    orders_visits_assets.before_img_file_path,
    orders_visits_assets.before_img_files_names,
    orders_visits_assets.before_img_file_name,
    orders_visits_assets.before_img_file_name_thumb,
    orders_visits_assets.before_recorder,
    orders_visits_assets.before_latitude,
    orders_visits_assets.before_longitude,
    orders_visits_assets.before_priority_id,
    before_priorities.description AS before_priority_description,
    orders_visits_assets.after_unit_id,
    after_units.code AS after_unit_code,
    after_units.description_full AS after_unit_description,
    after_units.latitude AS after_unit_latitude,
    after_units.longitude AS after_unit_longitude,
    orders_visits_assets.after_unit_asset_tag_id,
    orders_visits_assets.after_tag_id,
    after_tags.description AS after_tag_description,
    orders_visits_assets.after_tag_sub_id,
    after_tags_subs.description AS after_tag_sub_description,
    orders_visits_assets.after_status_id,
    after_status.description AS after_status_description,
    after_status.code AS after_status_code,
    after_status.color AS after_status_color,
    orders_visits_assets.after_status_at,
    orders_visits_assets.after_comments,
    orders_visits_assets.after_img_file_path,
    orders_visits_assets.after_img_files_names,
    orders_visits_assets.after_img_file_name,
    orders_visits_assets.after_img_file_name_thumb,
    orders_visits_assets.after_recorder,
    orders_visits_assets.after_latitude,
    orders_visits_assets.after_longitude,
    orders_visits_assets.after_priority_id,
    after_priorities.description AS after_priority_description,
    orders_visits_assets.processing_id,
    cfg_orders_visits_processing.description AS processing_description,
    orders_visits_assets.moved_comments,
    orders_visits_assets.reported_user_id,
    users_reported.name_short AS reported_user_name_short,
    orders_visits_assets.reported_at,
    orders_visits_assets.disapproved_user_id,
    users_disapproved.name_short AS disapproved_user_name_short,
    orders_visits_assets.disapproved_at,
    orders_visits_assets.disapproved_notes,
    orders_visits_assets.approved_user_id,
    users_approved.name_short AS approved_user_name_short,
    orders_visits_assets.approved_at,
    orders_visits_assets.activities_searchable,
    orders_visits_assets.cart_materials_amount,
    orders_visits_assets.materials_value,
    orders_visits_assets.services_value,
    orders_visits_assets.vehicles_value,
    orders_visits_assets.total_value,
    orders_visits_assets.version_mode,
    orders_visits_assets.is_filed,
    orders_visits_assets.before_client_id,
    before_clients.name AS before_client_name,
    orders_visits_assets.after_client_id,
    after_clients.name AS after_client_name,
    orders_visits_assets.before_location,
    orders_visits_assets.after_location,
    orders_visits_assets.activities_description,
    orders_visits_assets.maintenance_plan_id,
    orders_visits_assets.maintenance_plan_progress,
    orders_visits_assets.has_recorder,
    cfg_assets_types.description AS asset_type_description,
    orders_visits_assets.before_tag_sub_location_id,
    before_sub_locations.code AS before_tag_sub_location_code,
    before_sub_locations.description AS before_tag_sub_location_description,
    orders_visits_assets.after_tag_sub_location_id,
    after_sub_locations.code AS after_tag_sub_location_code,
    after_sub_locations.description AS after_tag_sub_location_description,
    COALESCE(before_tags_subs.requires_recorder, false) AS before_tag_sub_requires_recorder,
    orders_visits_assets.recorder_waiver_reason
   FROM public.orders_visits_assets
     LEFT JOIN public.v_orders_visits ON orders_visits_assets.ov_id = v_orders_visits.id
     LEFT JOIN public.v_orders ON orders_visits_assets.o_id = v_orders.id
     LEFT JOIN public.assets ON orders_visits_assets.asset_id = assets.id
     LEFT JOIN public.cfg_assets_types ON assets.type_id = cfg_assets_types.id
     LEFT JOIN public.cfg_assets_tags before_tags ON orders_visits_assets.before_tag_id = before_tags.id
     LEFT JOIN public.cfg_assets_tags_subs before_tags_subs ON orders_visits_assets.before_tag_sub_id = before_tags_subs.id
     LEFT JOIN public.cfg_assets_statuses before_status ON orders_visits_assets.before_status_id = before_status.id
     LEFT JOIN public.cfg_assets_tags after_tags ON orders_visits_assets.after_tag_id = after_tags.id
     LEFT JOIN public.cfg_assets_tags_subs after_tags_subs ON orders_visits_assets.after_tag_sub_id = after_tags_subs.id
     LEFT JOIN public.cfg_assets_statuses after_status ON orders_visits_assets.after_status_id = after_status.id
     LEFT JOIN public.cfg_orders_visits_processing ON orders_visits_assets.processing_id = cfg_orders_visits_processing.id
     LEFT JOIN public.units before_units ON orders_visits_assets.before_unit_id = before_units.id
     LEFT JOIN public.units after_units ON orders_visits_assets.after_unit_id = after_units.id
     LEFT JOIN public.users users_reported ON orders_visits_assets.reported_user_id = users_reported.id
     LEFT JOIN public.users users_disapproved ON orders_visits_assets.disapproved_user_id = users_disapproved.id
     LEFT JOIN public.users users_approved ON orders_visits_assets.approved_user_id = users_approved.id
     LEFT JOIN public.cfg_assets_priorities before_priorities ON orders_visits_assets.before_priority_id = before_priorities.id
     LEFT JOIN public.cfg_assets_priorities after_priorities ON orders_visits_assets.after_priority_id = after_priorities.id
     LEFT JOIN public.clients before_clients ON orders_visits_assets.before_client_id = before_clients.id
     LEFT JOIN public.clients after_clients ON orders_visits_assets.after_client_id = after_clients.id
     LEFT JOIN public.cfg_assets_tags_subs_locations before_sub_locations ON orders_visits_assets.before_tag_sub_location_id = before_sub_locations.id
     LEFT JOIN public.cfg_assets_tags_subs_locations after_sub_locations ON orders_visits_assets.after_tag_sub_location_id = after_sub_locations.id
  WHERE orders_visits_assets.is_deleted = false;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Conferência (rodar depois): as duas devem responder, com false e motivo nulo.
--   SELECT id, tag_sub_requires_recorder FROM public.v_assets LIMIT 1;
--   SELECT id, before_tag_sub_requires_recorder, recorder_waiver_reason FROM public.v_orders_visits_assets LIMIT 1;
