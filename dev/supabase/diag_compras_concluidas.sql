-- Somente leitura. Compras concluídas antes da 20261225 podem não ter entrado no
-- estoque, ou ter entrado em outro almoxarifado. Conferir com o estoque físico.
SELECT mp.id AS compra,
       mp.code AS codigo,
       mp.concluded_at AS concluida_em,
       m.provider_company_id AS empresa,
       m.code AS material,
       m.description AS descricao,
       w.description AS almoxarifado_da_compra,
       mp.quantity AS quantidade_gravada,
       mp.unit_price AS valor_gravado,
       COALESCE(s.saldos, 'SEM SALDO CADASTRADO') AS saldo_atual_por_almoxarifado,
       s.tem_almoxarifado_da_compra IS NOT TRUE AS suspeita
  FROM public.materials_purchases mp
  JOIN public.materials m ON m.id = mp.material_id
  LEFT JOIN public.warehouses w ON w.id = mp.warehouse_id
  LEFT JOIN LATERAL (
        SELECT string_agg(w2.description || ': ' || wm.quantity, '; ' ORDER BY w2.description) AS saldos,
               bool_or(wm.warehouse_id = mp.warehouse_id) AS tem_almoxarifado_da_compra
          FROM public.warehouses_materials wm
          JOIN public.warehouses w2 ON w2.id = wm.warehouse_id
         WHERE wm.material_id = mp.material_id AND NOT COALESCE(wm.is_deleted, false)
       ) s ON true
 WHERE mp.status_id = 3 AND NOT COALESCE(mp.is_deleted, false)
 ORDER BY suspeita DESC, mp.concluded_at DESC;
