-- Avisos de líder em visita sem posição. Somente leitura: não envia nada.
-- Requer a migration 20261289. Rode uma consulta por vez no SQL Editor.
-- Cadastro de todos os líderes (regime, expediente, WhatsApp): diag_leader_busy_alerts.sql, consulta 1.

-- 1) Líderes em visita agora. Só AVISAR receberia mensagem.
SELECT * FROM public.fn_leader_position_alerts_preview();

-- 2) Avisos dos últimos 7 dias. Muitos para a mesma pessoa = sinal instável ou uso pelo navegador.
SELECT u.name_short, count(*) AS avisos, min(a.created_at) AS primeiro, max(a.created_at) AS ultimo
  FROM public.leader_position_alerts a
  JOIN public.users u ON u.id = a.user_id
 WHERE a.created_at >= timezone('America/Sao_Paulo', now()) - interval '7 days'
 GROUP BY u.id, u.name_short
 ORDER BY avisos DESC, u.name_short;
