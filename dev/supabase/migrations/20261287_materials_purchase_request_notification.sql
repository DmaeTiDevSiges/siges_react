-- ============================================================================
-- Migration: 20261287_materials_purchase_request_notification.sql
-- Ao criar uma solicitação de compra (status 1, "A Autorizar"), quem pode
-- autorizar recebe notificação no app ('Compra a Autorizar', com material_id).
--   • Destinatários: usuários ativos da empresa do material com a permissão
--     'materials_purchases_authorizations' (ver) no perfil, ou super admin.
--   • Quem solicitou não recebe aviso.
--   • Falha no aviso não impede a solicitação.
-- Aplicar no SQL Editor. Idempotente.
-- Reverter: 20261287_materials_purchase_request_notification_DOWN.sql
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.fc_materials_purchase_notify_request()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_material record;
    v_from     record;
BEGIN
    SELECT m.code, m.description, m.unit, m.provider_company_id INTO v_material
      FROM public.materials m WHERE m.id = NEW.material_id;
    IF v_material.provider_company_id IS NULL THEN
        RETURN NEW;
    END IF;
    SELECT u.id, u.name_short INTO v_from FROM public.users u WHERE u.id = NEW.requester_user_id;

    INSERT INTO public.users_notifications
           (user_id_to, user_id_from, user_from_name_short, title, body, type, material_id, company_id, is_read, created_at)
    SELECT u.id, v_from.id, v_from.name_short, 'Compra a Autorizar',
           left(format(E'%s solicitou a compra do material %s.\nQuantidade: %s\nValor Total: R$ %s',
                       COALESCE(v_from.name_short, 'Um usuário'),
                       concat_ws(' - ', NULLIF(v_material.code, ''), v_material.description),
                       concat_ws(' ', replace(trim_scale(NEW.quantity)::text, '.', ','), NULLIF(v_material.unit, '')),
                       translate(to_char(NEW.total_price, 'FM999,999,999,990.00'), ',.', '.,')), 1000),
           'Compra a Autorizar', NEW.material_id, v_material.provider_company_id, false,
           timezone('America/Sao_Paulo', now())
      FROM public.users u
     WHERE u.company_id = v_material.provider_company_id
       AND COALESCE(u.is_available, true)
       AND u.id IS DISTINCT FROM NEW.requester_user_id
       AND (u.is_admin_super
            OR EXISTS (SELECT 1
                         FROM public.cfg_profiles_access pa
                         JOIN public.cfg_routes r ON r.id = pa.route_id
                        WHERE pa.profile_id = u.profile_id
                          AND r.route_key = 'materials_purchases_authorizations'
                          AND r.is_available
                          AND pa.can_view));
    RETURN NEW;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'Aviso da solicitação de compra % não enviado: %', NEW.id, SQLERRM;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.fc_materials_purchase_notify_request() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_materials_purchase_notify_request ON public.materials_purchases;
CREATE TRIGGER trg_materials_purchase_notify_request
    AFTER INSERT ON public.materials_purchases
    FOR EACH ROW WHEN (NEW.status_id = 1)
    EXECUTE FUNCTION public.fc_materials_purchase_notify_request();

COMMIT;

-- Conferência: quem receberá os avisos, por empresa (vazio = ninguém tem a permissão):
SELECT u.company_id, count(*) AS autorizadores
  FROM public.users u
 WHERE COALESCE(u.is_available, true)
   AND (u.is_admin_super
        OR EXISTS (SELECT 1 FROM public.cfg_profiles_access pa
                     JOIN public.cfg_routes r ON r.id = pa.route_id
                    WHERE pa.profile_id = u.profile_id AND pa.can_view AND r.is_available
                      AND r.route_key = 'materials_purchases_authorizations'))
 GROUP BY u.company_id ORDER BY u.company_id;
