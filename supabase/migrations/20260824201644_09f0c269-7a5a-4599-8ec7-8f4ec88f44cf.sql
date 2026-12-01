ALTER TYPE public.chamado_tipo ADD VALUE IF NOT EXISTS 'RETIRADA_EMBARCADOS';
ALTER TYPE public.chamado_tipo ADD VALUE IF NOT EXISTS 'ORCAMENTO_REVISAO';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'public' AND t.typname = 'destino_embarcado') THEN
    CREATE TYPE public.destino_embarcado AS ENUM ('DEVOLVIDO_ESTOQUE', 'REINSTALADO_OUTRO_VEICULO', 'DESCARTADO_POR_AVARIA');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'public' AND t.typname = 'motivo_revisao_orcamento') THEN
    CREATE TYPE public.motivo_revisao_orcamento AS ENUM ('MUDANCA_ESCOPO', 'AVARIA_POSTERIOR', 'RENEGOCIACAO', 'DIVERGENCIA', 'OUTRO');
  END IF;
END $$;