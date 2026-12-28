-- Apaga a cópia de segurança criada pela 20261297. O app não usa esta tabela.
-- Depois disto, a 20261297_..._DOWN.sql não funciona mais: os valores antigos
-- de modelo e nº de série deixam de existir. Pode rodar mais de uma vez.
DROP TABLE IF EXISTS public.assets_model_serial_backup_20261297;
