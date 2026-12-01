-- =====================================================================
-- DreamPulse · esquema de base de datos para Supabase
-- Pégalo completo en: Supabase > SQL Editor > New query > Run
-- Es seguro ejecutarlo más de una vez.
-- =====================================================================

-- 1) PERFILES (meta de sueño por usuario) -----------------------------
create table if not exists public.profiles (
  id             uuid primary key references auth.users(id) on delete cascade,
  display_name   text,
  goal_hours     numeric(3,1) not null default 8.0 check (goal_hours between 3 and 14),
  target_bedtime time not null default '22:30',
  target_wake    time not null default '06:30',
  created_at     timestamptz not null default now()
);

-- 2) REGISTROS DE SUEÑO (una fila por noche) -------------------------
create table if not exists public.sleep_logs (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users(id) on delete cascade,
  sleep_date       date not null,                 -- fecha LOCAL en la que te despiertas
  bedtime          timestamptz not null,          -- hora de dormir (UTC)
  wake_time        timestamptz not null,          -- hora de despertar (UTC)
  duration_minutes integer not null default 0 check (duration_minutes between 1 and 1200),
  quality          smallint check (quality between 1 and 5),
  mood             text check (mood in ('descansado','normal','cansado','irritable')),
  notes            text,
  source           text not null default 'web' check (source in ('web','app','wearable')),
  avg_heart_rate   integer check (avg_heart_rate between 20 and 250),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (user_id, sleep_date)
);
create index if not exists sleep_logs_user_date_idx on public.sleep_logs (user_id, sleep_date desc);

-- 3) LECTURAS DEL WEARABLE (ritmo cardiaco, movimiento, SpO2) ---------
create table if not exists public.wearable_readings (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  recorded_at  timestamptz not null default now(),
  heart_rate   integer check (heart_rate between 20 and 250),
  movement     numeric(5,2),
  spo2         integer check (spo2 between 50 and 100),
  device_name  text,
  source       text not null default 'app' check (source in ('web','app','wearable'))
);
create index if not exists wearable_user_time_idx on public.wearable_readings (user_id, recorded_at desc);

-- 4) TRIGGER: calcula la duración y updated_at en el servidor -------
create or replace function public.dp_set_duration()
returns trigger language plpgsql as $$
begin
  new.duration_minutes := round(extract(epoch from (new.wake_time - new.bedtime)) / 60)::int;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists dp_sleep_logs_duration on public.sleep_logs;
create trigger dp_sleep_logs_duration
  before insert or update on public.sleep_logs
  for each row execute function public.dp_set_duration();

-- 5) TRIGGER: crea el perfil automáticamente al registrarse ---------
create or replace function public.dp_handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists dp_on_auth_user_created on auth.users;
create trigger dp_on_auth_user_created
  after insert on auth.users
  for each row execute function public.dp_handle_new_user();

-- 6) SEGURIDAD (RLS): cada usuario solo ve y edita sus filas --------
alter table public.profiles          enable row level security;
alter table public.sleep_logs        enable row level security;
alter table public.wearable_readings enable row level security;

drop policy if exists "perfil propio" on public.profiles;
create policy "perfil propio" on public.profiles
  for all to authenticated
  using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "sueño propio" on public.sleep_logs;
create policy "sueño propio" on public.sleep_logs
  for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "lecturas propias" on public.wearable_readings;
create policy "lecturas propias" on public.wearable_readings
  for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 7) TIEMPO REAL: la web se actualiza cuando la app guarda datos ----
do $$ begin
  alter publication supabase_realtime add table public.sleep_logs;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.wearable_readings;
exception when duplicate_object then null; end $$;
