-- Simulação dos avisos de visita aberta além da jornada. Somente leitura: não envia nada.
-- Requer a migration 20261254. Rode uma consulta por vez no SQL Editor.

-- 1) Líderes ativos: confira o regime com a escala real antes de ativar.
SELECT u.id, u.name_short,
       left(u.shift_start::text, 5) || '–' || left(u.shift_end::text, 5) AS expediente,
       COALESCE(u.work_regime, 'NÃO DEFINIDO') AS regime,
       u.shift_reference_date AS dia_referencia,
       CASE WHEN u.work_regime IS NULL THEN 'definir o regime'
            WHEN u.shift_start IS NULL OR u.shift_end IS NULL OR u.shift_start = u.shift_end THEN 'corrigir o expediente'
            WHEN u.work_regime = '12X36' AND u.shift_reference_date IS NULL THEN 'informar o dia de referência'
            ELSE '' END AS pendencia,
       CASE WHEN COALESCE(u.mobile_whatsapp, '') = '' THEN 'não' ELSE 'sim' END AS tem_whatsapp
  FROM public.users u
 WHERE u.is_team_leader IS TRUE AND u.status_id = 2
 ORDER BY pendencia DESC, regime, u.name_short;

-- 2) Visitas abertas e quando o líder seria avisado.
SELECT * FROM public.fn_leader_busy_alerts_preview();
