-- Somente leitura. Confere o banco antes da migration 20261254.
WITH esperadas(t, c) AS (VALUES
  ('users','id'),('users','name_short'),('users','name_full'),('users','status_id'),('users','is_team_leader'),
  ('users','mobile_whatsapp'),('users','shift_start'),('users','shift_end'),
  ('orders_visits','id'),('orders_visits','ov_mask'),('orders_visits','o_id'),('orders_visits','ov_started_at'),
  ('orders_visits','ov_status_id'),('orders_visits','ov_team_leader_id'),('orders_visits','is_deleted'),
  ('orders_visits','is_canceled'),('orders_visits','ov_is_filed'),
  ('users_notifications','user_id_to'),('users_notifications','user_id_from'),('users_notifications','title'),
  ('users_notifications','body'),('users_notifications','type'),('users_notifications','page_target'),
  ('users_notifications','o_id'),('users_notifications','ov_id'),('users_notifications','is_read'),
  ('users_notifications','created_at'),('users_notifications','user_to_whatsapp')
), agora AS (SELECT timezone('America/Sao_Paulo', now()) AS sp)
SELECT '1 colunas faltando' AS item, COALESCE(string_agg(e.t || '.' || e.c, ', '), 'nenhuma') AS resultado
  FROM esperadas e
 WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns i
                    WHERE i.table_schema = 'public' AND i.table_name = e.t AND i.column_name = e.c)
UNION ALL
SELECT '2 tipos', string_agg(i.column_name || ' ' || i.data_type, ', ' ORDER BY i.column_name)
  FROM information_schema.columns i
 WHERE i.table_schema = 'public'
   AND (i.table_name, i.column_name) IN (('users','shift_start'),('users','shift_end'),('orders_visits','ov_started_at'),
                                         ('users','shift_reference_date'))
UNION ALL
SELECT '3 gatilhos ' || c.relname, string_agg(g.tgname || ' (' || g.tgenabled::text || ')', ', ' ORDER BY g.tgname)
  FROM pg_trigger g JOIN pg_class c ON c.oid = g.tgrelid
 WHERE NOT g.tgisinternal
   AND c.oid IN ('public.users'::regclass, 'public.orders_visits'::regclass, 'public.users_notifications'::regclass)
 GROUP BY c.relname
UNION ALL
SELECT '4 já existe?', COALESCE(to_regclass('public.leader_busy_alerts')::text, 'não')
UNION ALL
SELECT '5 última visita iniciada / agora em SP', max(ov.ov_started_at)::text || ' / ' || max(a.sp)::text
  FROM public.orders_visits ov CROSS JOIN agora a
UNION ALL
SELECT '6 visitas abertas / abertas há mais de 24h',
       count(*)::text || ' / ' || (count(*) FILTER (WHERE ov.ov_started_at < a.sp - interval '24 hours'))::text
  FROM public.orders_visits ov CROSS JOIN agora a
 WHERE ov.ov_status_id = 1 AND COALESCE(ov.is_deleted, false) = false
   AND COALESCE(ov.is_canceled, false) = false AND COALESCE(ov.ov_is_filed, false) = false
UNION ALL
SELECT '7 líderes ativos ' || COALESCE(left(u.shift_start::text, 5), '?') || '-' || COALESCE(left(u.shift_end::text, 5), '?'),
       count(*)::text || ' (sem WhatsApp: ' || count(*) FILTER (WHERE COALESCE(u.mobile_whatsapp, '') = '') || ')'
  FROM public.users u
 WHERE u.is_team_leader IS TRUE AND u.status_id = 2
 GROUP BY u.shift_start, u.shift_end
ORDER BY 1;
