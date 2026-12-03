-- ===========================================================
-- Apagar contas de teste (e todos os dados associados).
-- Cola no Supabase -> SQL Editor.
--
-- PASSO 1: corre só o SELECT abaixo e confirma que são mesmo as
-- contas que queres apagar (confere os "id").
-- PASSO 2: se estiver certo, seleciona e corre o bloco "DELETE"
-- a seguir. Isto NÃO tem volta atrás.
-- ===========================================================

-- PASSO 1 — confirmar quais contas vão ser apagadas
select id, name, created_at from public.profiles
where lower(name) in ('ana', 'petra') or lower(id) in ('ana', 'petra');

-- PASSO 2 — apagar essas contas e todos os dados associados
-- (ajusta a lista de nomes/ids se o SELECT acima mostrar outra coisa)
do $$
declare
  ids text[];
begin
  select array_agg(id) into ids from public.profiles
  where lower(name) in ('ana', 'petra') or lower(id) in ('ana', 'petra');

  if ids is null or array_length(ids, 1) is null then
    raise notice 'Nenhuma conta encontrada com esses nomes/ids.';
    return;
  end if;

  delete from public.measurements       where profile = any(ids);
  delete from public.workout_logs       where profile = any(ids);
  delete from public.gym_days           where profile = any(ids);
  delete from public.sleep_logs         where profile = any(ids);
  delete from public.custom_exercises   where profile = any(ids);
  delete from public.monthly_goals      where profile = any(ids);
  delete from public.water_checkins     where profile = any(ids);
  delete from public.mood_logs          where profile = any(ids);
  delete from public.meal_checkins      where profile = any(ids);
  delete from public.rest_logs          where profile = any(ids);
  delete from public.profiles           where id = any(ids);

  raise notice 'Apagadas % conta(s): %', array_length(ids, 1), ids;
end $$;
