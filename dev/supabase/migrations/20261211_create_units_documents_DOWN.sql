-- ============================================================================
-- Reverte a 20261211_create_units_documents.sql
-- ATENÇÃO: apaga os registros dos documentos e dos tipos (não há como recuperar
-- pelo app). Os PDFs continuam no R2.
-- ============================================================================

BEGIN;

DROP TABLE IF EXISTS public.units_documents;
DROP TABLE IF EXISTS public.cfg_units_documents_types;

DROP FUNCTION IF EXISTS public.fc_units_documents_guard();
DROP FUNCTION IF EXISTS public.fc_units_documents_types_guard();

DELETE FROM public.cfg_profiles_access
 WHERE route_id IN (SELECT id FROM public.cfg_routes
                     WHERE route_key IN ('units_documents', 'units_documents_types', 'settings_units_documents_types'));
DELETE FROM public.cfg_routes
 WHERE route_key IN ('units_documents', 'units_documents_types', 'settings_units_documents_types');

NOTIFY pgrst, 'reload schema';

COMMIT;
