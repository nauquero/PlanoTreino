-- =====================================================================
-- Estatísticas (acesso reservado) — Supabase / Postgres
--
-- Como usar: Supabase → SQL Editor → New query → cola este ficheiro
-- inteiro → Run. Pode ser executado mais do que uma vez sem estragar
-- dados existentes.
--
-- Depois de correr este ficheiro, define a TUA chave de acesso (não a
-- cole aqui nem a mandes para o GitHub) correndo à parte, só tu:
--
--   update public.admin_access set key_hash = crypt('ESCOLHE_UMA_CHAVE_FORTE', gen_salt('bf')) where id = 1;
--
-- Depois acedes às estatísticas em: https://nauquero.github.io/PlanoTreino/?admin=1
-- (substitui pelo endereço real do site) e introduzes essa chave.
-- Não é um PIN de nenhuma conta: é só teu.
-- =====================================================================

create table if not exists public.admin_access (
  id       int primary key default 1,
  key_hash text
);
insert into public.admin_access (id) values (1) on conflict (id) do nothing;
alter table public.admin_access enable row level security;
revoke all on public.admin_access from anon, authenticated;

create or replace function public.admin_stats(p_key text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  acc public.admin_access;
begin
  select * into acc from public.admin_access where id = 1;
  if acc.key_hash is null or p_key is null or acc.key_hash <> crypt(p_key, acc.key_hash) then
    return jsonb_build_object('ok', false, 'error', 'invalid_pin');
  end if;

  return jsonb_build_object(
    'ok', true,
    'total_profiles', (select count(*) from public.profiles),
    'ages', coalesce((
      select jsonb_agg(extract(year from age(public.today_pt(), (profile_data->>'birth')::date))::int)
      from public.profiles where profile_data->>'birth' is not null), '[]'::jsonb),
    'heights', coalesce((
      select jsonb_agg((profile_data->>'height_cm')::numeric)
      from public.profiles where profile_data->>'height_cm' is not null), '[]'::jsonb),
    'genders', coalesce((
      select jsonb_object_agg(g, c) from (
        select coalesce(profile_data->>'gender', 'desconhecido') g, count(*) c
        from public.profiles group by 1
      ) t), '{}'::jsonb),
    'focus', coalesce((
      select jsonb_object_agg(focus, c) from (
        select focus, count(*) c from public.profiles group by focus
      ) t), '{}'::jsonb),
    'weights', coalesce((
      select jsonb_agg(w) from (
        select distinct on (profile) weight w from public.measurements
        where weight is not null order by profile, date desc
      ) t), '[]'::jsonb)
  );
end;
$$;

grant execute on function public.admin_stats(text) to anon;
