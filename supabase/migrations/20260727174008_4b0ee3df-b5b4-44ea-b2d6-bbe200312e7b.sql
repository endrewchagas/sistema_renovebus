ALTER TABLE public.chamados
  ADD CONSTRAINT chamados_solicitante_profiles_fkey FOREIGN KEY (solicitante_id) REFERENCES public.profiles(id) ON DELETE SET NULL NOT VALID,
  ADD CONSTRAINT chamados_responsavel_profiles_fkey FOREIGN KEY (responsavel_id) REFERENCES public.profiles(id) ON DELETE SET NULL NOT VALID;

ALTER TABLE public.veiculos
  ADD CONSTRAINT veiculos_responsavel_profiles_fkey FOREIGN KEY (responsavel_id) REFERENCES public.profiles(id) ON DELETE SET NULL NOT VALID;

ALTER TABLE public.comentarios
  ADD CONSTRAINT comentarios_autor_profiles_fkey FOREIGN KEY (autor_id) REFERENCES public.profiles(id) ON DELETE SET NULL NOT VALID;

ALTER TABLE public.historico_auditoria
  ADD CONSTRAINT historico_auditoria_usuario_profiles_fkey FOREIGN KEY (usuario_id) REFERENCES public.profiles(id) ON DELETE SET NULL NOT VALID;

ALTER TABLE public.aprovacoes
  ADD CONSTRAINT aprovacoes_solicitante_profiles_fkey FOREIGN KEY (solicitante_id) REFERENCES public.profiles(id) ON DELETE SET NULL NOT VALID;