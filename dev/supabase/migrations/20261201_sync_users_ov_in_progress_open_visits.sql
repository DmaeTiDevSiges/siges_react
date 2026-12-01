-- Reparo: membro de visita em aberto (ov_status_id = 1) com users.ov_id_in_progress
-- nulo/0 fica "disponível" por engano. Preenche a cópia a partir da equipe da visita.
-- Só toca quem não aponta para nenhuma visita; se houver mais de uma, usa a mais recente.

UPDATE public.users u
SET ov_id_in_progress = v.id,
    is_available = false,
    is_ov_in_progress = true,
    o_id_in_progress = v.o_id,
    ov_id_in_progress_mask = v.ov_mask
FROM (
    SELECT DISTINCT ON (t.user_id) t.user_id, ov.id, ov.o_id, ov.ov_mask
      FROM public.orders_visits_teams t
      JOIN public.orders_visits ov ON ov.id = t.ov_id
     WHERE COALESCE(t.is_deleted, false) = false
       AND ov.ov_status_id = 1
       AND COALESCE(ov.is_deleted, false) = false
       AND COALESCE(ov.is_canceled, false) = false
       AND COALESCE(ov.ov_is_filed, false) = false
     ORDER BY t.user_id, ov.id DESC
) v
WHERE u.id = v.user_id
  AND COALESCE(u.ov_id_in_progress, 0) = 0;
