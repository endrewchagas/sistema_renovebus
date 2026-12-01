DO $$
BEGIN
  PERFORM cron.unschedule('notificar-chamados-vencidos');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

SELECT cron.schedule(
  'notificar-chamados-vencidos',
  '15 * * * *',
  $$SELECT public.notificar_chamados_vencidos();$$
);

REVOKE EXECUTE ON FUNCTION public.notificar_chamados_vencidos() FROM authenticated;