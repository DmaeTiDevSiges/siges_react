-- Prévia da 20261297: NÃO altera nada. Rodar ANTES de aplicar.
-- `gravar` = coluna vazia ou sem informação, ou diferença só de espaços e pontuação.
-- `conferir` = os dois valores informam algo diferente: a migration NÃO mexe.
-- `manter` = a tela só tem um texto sem informação ("(SEM MODELO)", "?", "."): fica o antigo.
WITH x AS (
    SELECT a.id AS asset_id, v.field_key,
           CASE v.field_key WHEN 'model' THEN a.model ELSE a.serial END AS old_value,
           btrim(CASE WHEN t.data_type <> 'select' THEN v.value
                      WHEN t.select_options_group_id IS NOT NULL THEN g.group_name
                      ELSE (SELECT o ->> 'label' FROM jsonb_array_elements(
                                CASE WHEN jsonb_typeof(t.select_options) = 'array' THEN t.select_options ELSE '[]'::jsonb END) o
                             WHERE o ->> 'value' = v.value LIMIT 1) END) AS new_value
      FROM public.assets a
      JOIN public.assets_attributes_values v ON v.asset_id = a.id AND v.field_key IN ('model', 'serial')
      JOIN public.cfg_assets_attributes t ON t.field_key = v.field_key
      JOIN public.cfg_assets_types_attributes ta
        ON ta.attribute_id = t.id AND ta.asset_type_id = a.type_id AND ta.is_available
      LEFT JOIN public.cfg_assets_attributes_groups g ON g.id::text = v.value
     WHERE NOT COALESCE(a.is_deleted, false)
), y AS (
    SELECT x.*, CASE WHEN new_value ~* '^\W*(sem\y.*|n/?[ai]|s/?n|0*)\W*$' THEN 'manter'
                     WHEN (COALESCE(old_value, '') ~* '^\W*(sem\y.*|n/?[ai]|s/?n|0*|x+|serial|modelo)\W*$'
        OR regexp_replace(upper(old_value), '[^A-Z0-9]', '', 'g') = regexp_replace(upper(new_value), '[^A-Z0-9]', '', 'g')) THEN 'gravar'
                     ELSE 'conferir' END AS acao
      FROM x
     WHERE COALESCE(new_value, '') <> '' AND new_value IS DISTINCT FROM old_value
)
SELECT acao, field_key AS campo, count(*) OVER (PARTITION BY acao, field_key) AS total,
       asset_id, old_value AS valor_antigo, new_value AS valor_da_tela
  FROM y
 ORDER BY acao, (COALESCE(old_value, '') = ''), field_key, asset_id;
