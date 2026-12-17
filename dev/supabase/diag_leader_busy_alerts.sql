-- Simulação dos avisos de visita aberta além da jornada. Somente leitura: não envia nada.
-- Requer a migration 20261254. Rode uma consulta por vez no SQL Editor.

-- 1) Líderes ativos: confira expediente e pendências antes de ativar.
--    Quem faz 12x36 e aparece com 08:00–18:00 está com o cadastro errado.
SELECT u.id, u.name_short, u.shift_start, u.shift_end, u.shift_reference_date,
       CASE WHEN u.shift_start IS NULL OR u.shift_end IS NULL OR u.shift_start = u.shift_end THEN 'indefinido'
            WHEN u.shift_end - u.shift_start >= interval '12 hours'
              OR (u.shift_end < u.shift_start AND u.shift_start - u.shift_end <= interval '12 hours') THEN '12x36'
            ELSE 'seg a sex' END AS regime,
       (SELECT s.due_at IS NULL
          FROM public.fn_leader_shift_due(timestamp '2026-12-17 12:00', u.shift_start, u.shift_end, u.shift_reference_date) s
       ) AS pendente,
       NULLIF(u.mobile_whatsapp, '') IS NOT NULL AS tem_whatsapp
  FROM public.users u
 WHERE u.is_team_leader IS TRUE AND u.status_id = 2
 ORDER BY pendente DESC, regime, u.name_short;

-- 2) Visitas abertas e quando o líder seria avisado.
SELECT * FROM public.fn_leader_busy_alerts_preview();
