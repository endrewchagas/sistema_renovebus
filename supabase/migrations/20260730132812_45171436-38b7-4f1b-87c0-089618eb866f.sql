CREATE EXTENSION IF NOT EXISTS pg_cron;

DO $$
BEGIN
  PERFORM cron.unschedule('processar-alertas-transferencia');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

SELECT cron.schedule(
  'processar-alertas-transferencia',
  '0 8 * * *',
  $$SELECT public.processar_alertas_transferencia();$$
);