-- Helpers de visibilidade por dono da oportunidade
create or replace function public.pode_ver_oportunidade(_oportunidade uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_authenticated_active() and (
    public.tem_perfil(array['gerente_comercial','diretoria','administrador','financeiro']::app_perfil[])
    or exists (
      select 1 from public.oportunidades o
      where o.id = _oportunidade
        and (o.responsavel_comercial_id = auth.uid() or o.criado_por = auth.uid())
    )
  )
$$;

create or replace function public.pode_editar_oportunidade(_oportunidade uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_authenticated_active() and (
    public.tem_perfil(array['gerente_comercial','administrador']::app_perfil[])
    or (
      public.tem_perfil(array['comercial']::app_perfil[])
      and exists (
        select 1 from public.oportunidades o
        where o.id = _oportunidade
          and (o.responsavel_comercial_id = auth.uid() or o.criado_por = auth.uid())
      )
    )
  )
$$;

revoke all on function public.pode_ver_oportunidade(uuid) from public;
revoke all on function public.pode_editar_oportunidade(uuid) from public;
grant execute on function public.pode_ver_oportunidade(uuid) to authenticated;
grant execute on function public.pode_editar_oportunidade(uuid) to authenticated;

-- oportunidades: vendedor vê/edita só as suas
drop policy if exists "oportunidades leitura restrita" on public.oportunidades;
drop policy if exists "oportunidades escrita comercial" on public.oportunidades;

create policy "oportunidades_select" on public.oportunidades
for select to authenticated
using (
  public.tem_perfil(array['gerente_comercial','diretoria','administrador','financeiro']::app_perfil[])
  or (public.is_authenticated_active() and (responsavel_comercial_id = auth.uid() or criado_por = auth.uid()))
);

create policy "oportunidades_insert" on public.oportunidades
for insert to authenticated
with check (
  public.tem_perfil(array['comercial','gerente_comercial','administrador']::app_perfil[])
  and (
    public.tem_perfil(array['gerente_comercial','administrador']::app_perfil[])
    or responsavel_comercial_id = auth.uid()
    or criado_por = auth.uid()
  )
);

create policy "oportunidades_update" on public.oportunidades
for update to authenticated
using (public.pode_editar_oportunidade(id))
with check (public.pode_editar_oportunidade(id));

create policy "oportunidades_delete" on public.oportunidades
for delete to authenticated
using (public.tem_perfil(array['gerente_comercial','administrador']::app_perfil[]));

-- oportunidade_veiculos: herda a regra da oportunidade
drop policy if exists "oport_veic leitura restrita" on public.oportunidade_veiculos;
drop policy if exists "oport_veic escrita comercial" on public.oportunidade_veiculos;

create policy "oport_veic_select" on public.oportunidade_veiculos
for select to authenticated
using (public.pode_ver_oportunidade(oportunidade_id));

create policy "oport_veic_insert" on public.oportunidade_veiculos
for insert to authenticated
with check (public.pode_editar_oportunidade(oportunidade_id));

create policy "oport_veic_update" on public.oportunidade_veiculos
for update to authenticated
using (public.pode_editar_oportunidade(oportunidade_id))
with check (public.pode_editar_oportunidade(oportunidade_id));

create policy "oport_veic_delete" on public.oportunidade_veiculos
for delete to authenticated
using (public.pode_editar_oportunidade(oportunidade_id));