-- Desfaz a 20261268. Aplicar só depois de voltar o app para a versão sem getLaunchInvoice.
DROP FUNCTION IF EXISTS public.fn_launch_invoice(bigint);
