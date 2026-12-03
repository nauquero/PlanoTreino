-- ===========================================================
-- Mais números no dashboard de Estatísticas (acesso reservado):
-- contas novas por mês, contas ativas, uso de cada funcionalidade
-- da Butty, treinos registados e streak médio.
-- Cola no Supabase -> SQL Editor -> Run. E seguro repetir; nao apaga dados.
--
-- "created_at" das contas que já existiam fica com a data em que este
-- ficheiro foi corrido (não há como saber a data real de criação delas).
-- Para contas novas a partir de agora fica correto.
-- ===========================================================

alter table public.profiles add column if not exists created_at timestamptz not null default now();
alter table public.profiles add column if not exists last_seen  timestamptz;

-- get_data passa a marcar "last_seen" sempre que alguém abre a app (login
-- ou sessão retomada), para depois sabermos quantas contas estão ativas.
create or replace function public.get_data(p_profile text, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare r text := public.auth_pin(p_profile, p_pin);
begin
  if r <> 'ok' then return jsonb_build_object('ok', false, 'error', r); end if;
  update public.profiles set last_seen = now() where id = p_profile;
  return jsonb_build_object(
    'ok', true,
    'version', 9,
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

-- admin_stats passa a trazer também: treinos totais, dias de treino
-- marcados, quantas contas usam cada funcionalidade, contas ativas
-- nos últimos 7/30 dias, contas novas por mês e o streak atual de
-- cada conta (para média e máximo), tudo sempre agregado.
create or replace function public.admin_stats(p_key text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  acc public.admin_access;
  v_signups jsonb;
  v_streaks jsonb;
begin
  select * into acc from public.admin_access where id = 1;
  if acc.key_hash is null or p_key is null or acc.key_hash <> crypt(p_key, acc.key_hash) then
    return jsonb_build_object('ok', false, 'error', 'invalid_pin');
  end if;

  select coalesce(jsonb_object_agg(label, c), '{}'::jsonb) into v_signups
  from (select to_char(created_at, 'YYYY-MM') label, count(*) c
        from public.profiles group by 1) t;

  select coalesce(jsonb_agg(cur), '[]'::jsonb) into v_streaks
  from (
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
    islands as (
      select profile, max(day) end_day, count(*) len
      from numbered group by profile, grp
    ),
    latest as (select profile, max(end_day) last_end from islands group by profile)
    select
      coalesce((select i.len from islands i where i.profile = p.id and i.end_day = l.last_end
                and l.last_end >= public.today_pt() - 1), 0) as cur
    from public.profiles p
    left join latest l on l.profile = p.id
  ) s;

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
    'active_7d',  (select count(*) from public.profiles where last_seen >= now() - interval '7 days'),
    'active_30d', (select count(*) from public.profiles where last_seen >= now() - interval '30 days'),
    'signups_by_month', v_signups,
    'streaks', v_streaks
  );
end;
$$;

grant execute on function public.get_data(text, text) to anon;
grant execute on function public.admin_stats(text)     to anon;
