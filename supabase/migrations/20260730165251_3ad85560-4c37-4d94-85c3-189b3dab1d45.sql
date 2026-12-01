create or replace function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
stable
set search_path = public
as $$
declare
  claims jsonb;
  v_perfil text;
  v_ativo boolean;
  v_unidade text;
begin
  select p.perfil::text, p.ativo, p.unidade
    into v_perfil, v_ativo, v_unidade
  from public.profiles p
  where p.id = (event->>'user_id')::uuid;

  claims := coalesce(event->'claims', '{}'::jsonb);

  if claims->'app_metadata' is null then
    claims := jsonb_set(claims, '{app_metadata}', '{}'::jsonb);
  end if;

  claims := jsonb_set(claims, '{app_metadata,perfil}', to_jsonb(coalesce(v_perfil, 'consulta')));
  claims := jsonb_set(claims, '{app_metadata,ativo}', to_jsonb(coalesce(v_ativo, false)));
  claims := jsonb_set(claims, '{app_metadata,unidade}', to_jsonb(coalesce(v_unidade, '')));

  return jsonb_set(event, '{claims}', claims);
end;
$$;

grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;
revoke execute on function public.custom_access_token_hook(jsonb) from authenticated, anon, public;

grant select on table public.profiles to supabase_auth_admin;

drop policy if exists "auth admin le profiles" on public.profiles;
create policy "auth admin le profiles" on public.profiles
  as permissive for select to supabase_auth_admin using (true);
