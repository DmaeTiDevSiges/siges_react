-- ==============================================================================
-- Migration: 20261297_assets_model_serial_from_attributes.sql
-- Acerta modelo e nº de série dos ativos já cadastrados. O formulário grava esses
-- campos como atributos do tipo de ativo; as colunas assets.model / assets.serial,
-- usadas na busca (searchable), tinham ficado com o texto antigo.
--
--   • Grava na coluna o que a tela mostra (nome da opção, não o id) quando a coluna
--     está vazia ou sem informação, ou quando só mudam espaços e pontuação.
--   • Valores diferentes de verdade ficam como estão: o antigo pode ser o código
--     completo (SSW900D0412T5E4 x SSW900). A PREVIA os lista como `conferir`.
--   • Não troca quando a tela só tem um texto sem informação ("(SEM MODELO)", "?",
--     "."): a coluna pode guardar o modelo real.
--   • Não mexe na marca: ela não entra mais na busca (20261296).
--   • Guarda os valores anteriores em assets_model_serial_backup_20261297.
--
-- O gatilho de assets refaz o searchable. Idempotente. Cada ativo alterado gera um
-- registro na auditoria. Não precisa reiniciar o "rest".
-- Antes: 20261297_assets_model_serial_from_attributes_PREVIA.sql
-- Reverter: 20261297_assets_model_serial_from_attributes_DOWN.sql
-- ==============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.assets_model_serial_backup_20261297 (
    asset_id  bigint NOT NULL,
    field_key text   NOT NULL,
    old_value text,
    new_value text   NOT NULL,
    PRIMARY KEY (asset_id, field_key)
);
-- Só para reverter: o app não lê esta tabela.
ALTER TABLE public.assets_model_serial_backup_20261297 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.assets_model_serial_backup_20261297 FROM PUBLIC, anon, authenticated;

CREATE TEMP TABLE tmp_model_serial ON COMMIT DROP AS
SELECT * FROM (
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
) x
 WHERE COALESCE(new_value, '') <> ''
   AND new_value IS DISTINCT FROM old_value
   AND NOT (new_value ~* '^\W*(sem\y.*|n/?[ai]|s/?n|0*)\W*$')
   AND (COALESCE(old_value, '') ~* '^\W*(sem\y.*|n/?[ai]|s/?n|0*|x+|serial|modelo)\W*$'
        OR regexp_replace(upper(old_value), '[^A-Z0-9]', '', 'g') = regexp_replace(upper(new_value), '[^A-Z0-9]', '', 'g'));

-- Rodar de novo mantém o valor original no backup.
INSERT INTO public.assets_model_serial_backup_20261297 (asset_id, field_key, old_value, new_value)
SELECT asset_id, field_key, old_value, new_value FROM tmp_model_serial
ON CONFLICT (asset_id, field_key) DO UPDATE SET new_value = EXCLUDED.new_value;

UPDATE public.assets a
   SET model = COALESCE(c.model, a.model), serial = COALESCE(c.serial, a.serial)
  FROM (SELECT asset_id,
               max(new_value) FILTER (WHERE field_key = 'model')  AS model,
               max(new_value) FILTER (WHERE field_key = 'serial') AS serial
          FROM tmp_model_serial GROUP BY asset_id) c
 WHERE a.id = c.asset_id;

COMMIT;

-- Conferência: quantos valores foram acertados e se algum não ficou na busca (deve ser 0).
SELECT b.field_key AS campo, count(*) AS acertados,
       count(*) FILTER (WHERE position(b.new_value in COALESCE(a.searchable, '')) = 0) AS fora_da_busca
  FROM public.assets_model_serial_backup_20261297 b
  JOIN public.assets a ON a.id = b.asset_id
 GROUP BY b.field_key;
