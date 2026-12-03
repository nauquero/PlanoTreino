-- ===========================================================
-- Sabe quem ainda tem a app instalada e ativa no telemóvel, e quem já
-- não a usa há mais de X dias — tabela de contas com filtros no
-- dashboard de Estatísticas.
--
-- Precisa de supabase/atualizar-estatisticas-avancadas.sql já corrido
-- antes (dá as colunas created_at/last_seen). Cola este ficheiro no
-- SQL Editor -> Run. E seguro repetir; nao apaga dados.
-- ===========================================================

alter table public.profiles add column if not exists installed_pwa          boolean not null default false;
alter table public.profiles add column if not exists last_standalone_seen   timestamptz;

-- get_data passa a receber se está a ser aberta como app instalada
-- (modo standalone), para sabermos quem a instalou e ainda a usa assim.
drop function if exists public.get_data(text, text);
create or replace function public.get_data(p_profile text, p_pin text, p_standalone boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare r text := public.auth_pin(p_profile, p_pin);
begin
  if r <> 'ok' then return jsonb_build_object('ok', false, 'error', r); end if;
  update public.profiles set
    last_seen = now(),
    installed_pwa = installed_pwa or p_standalone,
    last_standalone_seen = case when p_standalone then now() else last_standalone_seen end
  where id = p_profile;
  return jsonb_build_object(
    'ok', true,
    'version', 10,
    'profile', coalesce((select profile_data from public.profiles where id = p_profile), '{}'::jsonb),
    'measurements', coalesce((
      select jsonb_agg(to_jsonb(m) - 'profile' order by m.date)
      from public.measurements m where m.profile = p_profile), '[]'::jsonb),
    'logs', coalesce((
      select jsonb_agg(jsonb_build_object('id', l.id, 'exercise', l.exercise, 'date', l.date,
                                          'sets', l.sets, 'reps', l.reps, 'weight', l.weight,
                                          'minutes', l.minutes, 'distance', l.distance, 'note', l.note,
                                          'sets_json', l.sets_json)
                       order by l.date desc, l.id desc)
      from public.workout_logs l where l.profile = p_profile), '[]'::jsonb),
    'gym_days', coalesce((
      select jsonb_agg(g.day order by g.day)
      from public.gym_days g where g.profile = p_profile), '[]'::jsonb),
    'sleep', coalesce((
      select jsonb_agg(jsonb_build_object('day', s.day, 'hours', s.hours, 'quality', s.quality, 'bed_time', s.bed_time, 'wake_time', s.wake_time) order by s.day desc)
      from public.sleep_logs s where s.profile = p_profile), '[]'::jsonb),
    'moods', coalesce((
      select jsonb_agg(jsonb_build_object('day', mo.day, 'mood', mo.mood) order by mo.day desc)
      from public.mood_logs mo where mo.profile = p_profile), '[]'::jsonb),
    'meals', coalesce((
      select jsonb_agg(jsonb_build_object('day', me.day, 'ate', me.ate) order by me.day desc)
      from public.meal_checkins me where me.profile = p_profile), '[]'::jsonb),
    'waters', coalesce((
      select jsonb_agg(jsonb_build_object('day', w.day, 'ok', w.ok) order by w.day desc)
      from public.water_checkins w where w.profile = p_profile), '[]'::jsonb),
    'rest_days', coalesce((
      select jsonb_agg(rl.day order by rl.day)
      from public.rest_logs rl where rl.profile = p_profile), '[]'::jsonb),
    'custom_exercises', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'group_key', c.group_key, 'name', c.name, 'kind', c.kind,
                                          'effort', c.effort, 'distance_unit', c.distance_unit) order by c.id)
      from public.custom_exercises c where c.profile = p_profile), '[]'::jsonb),
    'goals', coalesce((
      select jsonb_agg(jsonb_build_object('month', g.month, 'days', g.days) order by g.month)
      from public.monthly_goals g where g.profile = p_profile), '[]'::jsonb)
  );
end;
$$;

grant execute on function public.get_data(text, text, boolean) to anon;

-- admin_stats passa a trazer também a lista de contas (nome, quando foi
-- criada, última vez vista, se instalou a app, se ainda a usa instalada
-- e o streak atual), para a tabela interativa com filtros no dashboard.
create or replace function public.admin_stats(p_key text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  acc public.admin_access;
  v_signups  jsonb;
  v_accounts jsonb;
begin
  select * into acc from public.admin_access where id = 1;
  if acc.key_hash is null or p_key is null or acc.key_hash <> crypt(p_key, acc.key_hash) then
    return jsonb_build_object('ok', false, 'error', 'invalid_pin');
  end if;

  select coalesce(jsonb_object_agg(label, c), '{}'::jsonb) into v_signups
  from (select to_char(created_at, 'YYYY-MM') label, count(*) c
        from public.profiles group by 1) t;

  select coalesce(jsonb_agg(jsonb_build_object(
      'name', p.name,
      'created_at', p.created_at,
      'last_seen', p.last_seen,
      'installed_pwa', p.installed_pwa,
      'last_standalone_seen', p.last_standalone_seen,
      'streak', coalesce(st.cur, 0)
    ) order by p.last_seen desc nulls last), '[]'::jsonb) into v_accounts
  from public.profiles p
  left join (
    with trained as (
      select profile, day from public.gym_days
      union
      select profile, date as day from public.workout_logs
    ),
    distinct_days as (select distinct profile, day from trained),
    numbered as (
      select profile, day, day - (row_number() over (partition by profile order by day))::int as grp
      from distinct_days
    ),
    islands as (select profile, max(day) end_day, count(*) len from numbered group by profile, grp),
    latest as (select profile, max(end_day) last_end from islands group by profile)
    select p2.id as profile,
      coalesce((select i.len from islands i where i.profile = p2.id and i.end_day = l.last_end
                and l.last_end >= public.today_pt() - 1), 0) as cur
    from public.profiles p2
    left join latest l on l.profile = p2.id
  ) st on st.profile = p.id;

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
      ) t), '[]'::jsonb),
    'total_workouts', (select count(*) from public.workout_logs),
    'total_gym_days', (select count(*) from public.gym_days),
    'water_users', (select count(distinct profile) from public.water_checkins),
    'sleep_users', (select count(distinct profile) from public.sleep_logs),
    'mood_users',  (select count(distinct profile) from public.mood_logs),
    'meal_users',  (select count(distinct profile) from public.meal_checkins),
    'signups_by_month', v_signups,
    'accounts', v_accounts
  );
end;
$$;

grant execute on function public.admin_stats(text) to anon;
