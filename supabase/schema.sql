-- =============================================================================
-- Linefit · esquema de base de datos para Supabase
--
-- Cómo usarlo: en tu proyecto de Supabase abre "SQL Editor", pega todo este
-- archivo y presiona "Run". Se puede ejecutar más de una vez sin problemas.
--
-- Seguridad: todas las tablas tienen RLS (Row Level Security). La app usa la
-- clave pública "anon", así que lo que cada persona puede ver o cambiar lo
-- deciden únicamente las políticas de este archivo:
--   · Entrenadores: ven y administran socios, rutinas, agenda y evaluaciones.
--   · Socios: ven solo sus propios datos, registran sus entrenamientos y
--     reservan clases grupales (con cupo controlado por la base de datos).
--   · Comunidad y avisos: los ve cualquier usuario con cuenta vinculada.
--   · Una cuenta se vincula sola cuando su correo confirmado coincide con el de
--     un socio o entrenador registrado.
-- =============================================================================

create extension if not exists pgcrypto;
create schema if not exists app;

-- -----------------------------------------------------------------------------
-- Tablas
-- -----------------------------------------------------------------------------

create table if not exists public.trainers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users (id) on delete set null,
  name text not null check (length(trim(name)) > 0),
  email text not null unique,
  specialty text,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.routines (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  category text,
  days int not null default 1 check (days between 1 and 7),
  sessions jsonb not null default '[]'::jsonb,
  exercises jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.members (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users (id) on delete set null,
  name text not null check (length(trim(name)) > 0),
  email text not null unique,
  active boolean not null default true,
  routine_id uuid references public.routines (id) on delete set null,
  trainer_id uuid references public.trainers (id) on delete set null,
  photo text,
  created_at timestamptz not null default now()
);

create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id) on delete cascade,
  title text not null,
  date date not null,
  "time" text not null,
  place text,
  created_at timestamptz not null default now()
);

create table if not exists public.workout_sessions (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id) on delete cascade,
  routine_name text,
  day_name text,
  date date not null,
  duration int check (duration between 0 and 600),
  completed int not null default 0,
  total int not null default 0,
  notes text,
  exercises jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.evaluations (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id) on delete cascade,
  date date not null,
  weight numeric(5, 1) not null,
  fat numeric(4, 1) not null,
  muscle numeric(5, 1) not null,
  visceral numeric(4, 1) not null,
  waist numeric(5, 1),
  note text,
  created_at timestamptz not null default now()
);

create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  member_id uuid references public.members (id) on delete set null,
  author_name text not null,
  author_role text,
  text text not null check (length(text) <= 500),
  attachments jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  author_name text not null,
  text text not null check (length(text) between 1 and 180),
  created_at timestamptz not null default now()
);

create table if not exists public.post_likes (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  primary key (post_id, user_id)
);

create table if not exists public.broadcasts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid default auth.uid() references auth.users (id) on delete set null,
  title text not null check (length(title) <= 70),
  message text not null check (length(message) <= 500),
  author_name text,
  created_at timestamptz not null default now()
);

create table if not exists public.broadcast_reads (
  broadcast_id uuid not null references public.broadcasts (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  primary key (broadcast_id, user_id)
);

create table if not exists public.fitcoin_transactions (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id) on delete cascade,
  user_id uuid default auth.uid() references auth.users (id) on delete set null,
  kind text not null check (kind in ('checkin', 'session', 'post', 'weekly', 'redeem', 'bonus')),
  label text not null,
  amount int not null,
  date date not null,
  created_at timestamptz not null default now(),
  -- Montos fijos por tipo: nadie puede regalarse puntos desde la app.
  constraint fitcoin_amounts check (
    (kind = 'checkin' and amount = 5) or
    (kind = 'session' and amount = 20) or
    (kind = 'post' and amount = 10) or
    (kind = 'weekly' and amount = 60) or
    (kind = 'redeem' and amount < 0) or
    (kind = 'bonus' and amount > 0)
  )
);

create table if not exists public.evaluation_bookings (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id) on delete cascade,
  trainer_id uuid references public.trainers (id) on delete set null,
  date date not null,
  "time" text not null,
  place text,
  note text,
  status text not null default 'programada' check (status in ('programada', 'realizada', 'ausente')),
  evaluation_id uuid references public.evaluations (id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.group_classes (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid references public.trainers (id) on delete set null,
  series_id uuid,
  name text not null check (length(trim(name)) > 0),
  description text,
  date date not null,
  "time" text not null,
  duration int not null default 45 check (duration between 10 and 240),
  capacity int not null default 15 check (capacity between 1 and 200),
  place text,
  -- Reservas hechas. Lo mantiene la base de datos (ver app.class_booking_rules).
  booked int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.class_bookings (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.group_classes (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (class_id, member_id)
);

-- Cada premio se puede ganar una sola vez por día (o por semana, en el reto).
create unique index if not exists fitcoin_once_per_day
  on public.fitcoin_transactions (member_id, kind, date)
  where kind in ('checkin', 'session', 'post', 'weekly');

create index if not exists members_trainer_idx on public.members (trainer_id);
create index if not exists appointments_member_date_idx on public.appointments (member_id, date);
create index if not exists sessions_member_date_idx on public.workout_sessions (member_id, date);
create index if not exists evaluations_member_idx on public.evaluations (member_id, date);
create index if not exists posts_created_idx on public.posts (created_at desc);
create index if not exists comments_post_idx on public.post_comments (post_id);
create index if not exists fitcoins_member_idx on public.fitcoin_transactions (member_id);
create index if not exists eval_bookings_date_idx on public.evaluation_bookings (date);
create index if not exists classes_date_idx on public.group_classes (date);
create index if not exists class_bookings_member_idx on public.class_bookings (member_id);

-- -----------------------------------------------------------------------------
-- Horario de evaluaciones de cada profesor
-- slots = { "0": ["10:00", "10:30", ...], ... }  (0 = lunes … 6 = domingo, bloques de 30 min)
-- -----------------------------------------------------------------------------

create table if not exists public.trainer_hours (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null unique references public.trainers (id) on delete cascade,
  slots jsonb not null default '{}'::jsonb check (jsonb_typeof(slots) = 'object'),
  created_at timestamptz not null default now()
);

-- Un profesor no puede tener dos evaluaciones agendadas a la misma hora.
create unique index if not exists eval_bookings_slot_uniq
  on public.evaluation_bookings (trainer_id, date, "time") where status = 'programada';

-- -----------------------------------------------------------------------------
-- Funciones de ayuda para las políticas (schema "app", no expuesto en la API)
-- -----------------------------------------------------------------------------

create or replace function app.current_trainer_id() returns uuid
  language sql stable security definer set search_path = public as
$$ select id from public.trainers where user_id = auth.uid() $$;

create or replace function app.current_member_id() returns uuid
  language sql stable security definer set search_path = public as
$$ select id from public.members where user_id = auth.uid() $$;

create or replace function app.is_trainer() returns boolean
  language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.trainers where user_id = auth.uid()) $$;

create or replace function app.is_admin() returns boolean
  language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.trainers where user_id = auth.uid() and is_admin) $$;

grant usage on schema app to authenticated;
grant execute on all functions in schema app to authenticated;

-- -----------------------------------------------------------------------------
-- Vinculación de cuentas por correo
-- -----------------------------------------------------------------------------

-- Al guardar un socio o entrenador, el correo se normaliza y user_id se calcula
-- en el servidor (se ignora lo que envíe la app).
create or replace function app.link_profile() returns trigger
  language plpgsql security definer set search_path = public, auth as
$$
begin
  new.email := lower(trim(new.email));
  select u.id into new.user_id
    from auth.users u
   where lower(u.email) = new.email and u.email_confirmed_at is not null
   limit 1;
  return new;
end
$$;

drop trigger if exists members_link on public.members;
create trigger members_link before insert or update on public.members
  for each row execute function app.link_profile();

drop trigger if exists trainers_link on public.trainers;
create trigger trainers_link before insert or update on public.trainers
  for each row execute function app.link_profile();

-- Cuando alguien confirma su correo, se vincula con su ficha.
create or replace function app.link_new_user() returns trigger
  language plpgsql security definer set search_path = public, auth as
$$
begin
  if new.email_confirmed_at is not null then
    update public.members set user_id = new.id
     where lower(email) = lower(new.email) and user_id is distinct from new.id;
    update public.trainers set user_id = new.id
     where lower(email) = lower(new.email) and user_id is distinct from new.id;
  end if;
  return new;
end
$$;

drop trigger if exists on_auth_user_linked on auth.users;
create trigger on_auth_user_linked after insert or update of email, email_confirmed_at on auth.users
  for each row execute function app.link_new_user();

-- -----------------------------------------------------------------------------
-- Reglas de Fitcoins que no caben en un CHECK
-- -----------------------------------------------------------------------------

create or replace function app.check_fitcoins() returns trigger
  language plpgsql security definer set search_path = public as
$$
declare
  balance int;
begin
  if app.is_trainer() then
    return new; -- el equipo puede corregir o bonificar
  end if;
  if new.kind = 'bonus' then
    raise exception 'Solo el equipo puede dar bonos' using errcode = '42501';
  end if;
  -- Premios diarios: solo para hoy (con margen por zona horaria).
  if new.kind in ('checkin', 'session', 'post') and new.date not between current_date - 1 and current_date + 1 then
    raise exception 'Fecha no válida para este premio' using errcode = '22023';
  end if;
  if new.kind = 'weekly' then
    if extract(isodow from new.date) <> 1 or new.date < current_date - 7 or new.date > current_date + 1 then
      raise exception 'Fecha no válida para el reto semanal' using errcode = '22023';
    end if;
    if (select count(*) from public.workout_sessions s
         where s.member_id = new.member_id and s.date >= new.date and s.date < new.date + 7) < 3 then
      raise exception 'El reto semanal requiere 3 entrenamientos' using errcode = '22023';
    end if;
  end if;
  if new.kind = 'redeem' then
    select coalesce(sum(amount), 0) into balance from public.fitcoin_transactions where member_id = new.member_id;
    if balance + new.amount < 0 then
      raise exception 'Saldo insuficiente' using errcode = '22023';
    end if;
  end if;
  return new;
end
$$;

drop trigger if exists fitcoins_rules on public.fitcoin_transactions;
create trigger fitcoins_rules before insert on public.fitcoin_transactions
  for each row execute function app.check_fitcoins();

-- -----------------------------------------------------------------------------
-- Progresión de rutinas: cada rutina puede tener un bloque (por ejemplo, 4–6
-- semanas). Cuando el socio registra todos sus entrenamientos (semanas máximas
-- × días por semana), pasa automáticamente a la rutina siguiente.
-- -----------------------------------------------------------------------------

alter table public.routines add column if not exists block_name text;
alter table public.routines add column if not exists block_min_weeks int check (block_min_weeks between 1 and 52);
alter table public.routines add column if not exists block_weeks int check (block_weeks between 1 and 52);
alter table public.routines add column if not exists next_routine_id uuid references public.routines (id) on delete set null;
alter table public.members add column if not exists routine_started date;
alter table public.members add column if not exists prev_routine_id uuid references public.routines (id) on delete set null;
alter table public.workout_sessions add column if not exists routine_id uuid references public.routines (id) on delete set null;

-- Cambia de rutina a los socios que completaron su bloque. Devuelve cuántos cambiaron.
-- La app la llama al abrir y al guardar un entrenamiento; un entrenador avanza a
-- todos, un socio solo a sí mismo.
create or replace function public.advance_routines() returns int
  language plpgsql security definer set search_path = public as
$$
declare
  m record;
  r public.routines;
  per_week int;
  done int;
  changed int := 0;
begin
  for m in
    select id, routine_id, routine_started from public.members
     where routine_id is not null
       and (app.is_trainer() or id = app.current_member_id())
  loop
    select * into r from public.routines where id = m.routine_id;
    continue when r.block_weeks is null or r.next_routine_id is null;
    per_week := greatest(1, coalesce(jsonb_array_length(nullif(r.sessions, '[]'::jsonb)), r.days, 1));
    select count(*) into done from public.workout_sessions s
     where s.member_id = m.id
       and (s.routine_id = r.id or (s.routine_id is null and s.routine_name = r.name))
       and (m.routine_started is null or s.date >= m.routine_started);
    if done >= r.block_weeks * per_week then
      update public.members
         set routine_id = r.next_routine_id, routine_started = app.gym_now()::date, prev_routine_id = r.id
       where id = m.id;
      changed := changed + 1;
    end if;
  end loop;
  return changed;
end
$$;

revoke all on function public.advance_routines() from public, anon;
grant execute on function public.advance_routines() to authenticated;

-- -----------------------------------------------------------------------------
-- Clases grupales: cupos y reservas
-- -----------------------------------------------------------------------------

-- Zona horaria del gimnasio, para saber si una clase ya comenzó.
create or replace function app.gym_now() returns timestamp
  language sql stable as
$$ select (now() at time zone 'America/Santiago') $$;

create or replace function app.class_booking_rules() returns trigger
  language plpgsql security definer set search_path = public as
$$
declare
  c public.group_classes;
begin
  if tg_op = 'INSERT' then
    -- Bloquea la clase para que dos reservas simultáneas no pasen el cupo.
    select * into c from public.group_classes where id = new.class_id for update;
    if not found then
      raise exception 'La clase no existe' using errcode = '22023';
    end if;
    if not app.is_trainer() then
      if new.member_id is distinct from app.current_member_id() then
        raise exception 'Solo puedes reservar para ti' using errcode = '42501';
      end if;
      if not exists (select 1 from public.members m where m.id = new.member_id and m.active) then
        raise exception 'Tu cuenta de socio no está activa' using errcode = '22023';
      end if;
      if c.date + c."time"::time <= app.gym_now() then
        raise exception 'La clase ya comenzó' using errcode = '22023';
      end if;
    end if;
    if c.booked >= c.capacity then
      raise exception 'La clase está llena' using errcode = '22023';
    end if;
    update public.group_classes set booked = booked + 1 where id = new.class_id;
    return new;
  end if;
  -- DELETE
  select * into c from public.group_classes where id = old.class_id for update;
  if found then
    if not app.is_trainer() and c.date + c."time"::time <= app.gym_now() then
      raise exception 'La clase ya comenzó; ya no se puede cancelar' using errcode = '22023';
    end if;
    update public.group_classes set booked = greatest(booked - 1, 0) where id = old.class_id;
  end if;
  return old;
end
$$;

drop trigger if exists class_booking_rules on public.class_bookings;
create trigger class_booking_rules before insert or delete on public.class_bookings
  for each row execute function app.class_booking_rules();

-- Nadie cambia el contador de reservas a mano, y el cupo no puede quedar bajo él.
create or replace function app.group_class_rules() returns trigger
  language plpgsql as
$$
begin
  if tg_op = 'INSERT' then
    new.booked := 0;
  elsif pg_trigger_depth() = 1 then
    new.booked := old.booked;
    if new.capacity < new.booked then
      raise exception 'El cupo no puede ser menor que las reservas (%)', new.booked using errcode = '22023';
    end if;
  end if;
  return new;
end
$$;

drop trigger if exists group_class_rules on public.group_classes;
create trigger group_class_rules before insert or update on public.group_classes
  for each row execute function app.group_class_rules();

-- -----------------------------------------------------------------------------
-- Políticas RLS
-- -----------------------------------------------------------------------------

alter table public.trainers enable row level security;
alter table public.routines enable row level security;
alter table public.members enable row level security;
alter table public.appointments enable row level security;
alter table public.workout_sessions enable row level security;
alter table public.evaluations enable row level security;
alter table public.posts enable row level security;
alter table public.post_comments enable row level security;
alter table public.post_likes enable row level security;
alter table public.broadcasts enable row level security;
alter table public.broadcast_reads enable row level security;
alter table public.fitcoin_transactions enable row level security;
alter table public.evaluation_bookings enable row level security;
alter table public.group_classes enable row level security;
alter table public.class_bookings enable row level security;
alter table public.trainer_hours enable row level security;

-- Borra las políticas anteriores de estas tablas para poder re-ejecutar el archivo.
do $$
declare p record;
begin
  for p in
    select policyname, tablename from pg_policies
     where schemaname = 'public' and tablename in (
       'trainers', 'routines', 'members', 'appointments', 'workout_sessions', 'evaluations', 'posts',
       'post_comments', 'post_likes', 'broadcasts', 'broadcast_reads', 'fitcoin_transactions',
       'evaluation_bookings', 'group_classes', 'class_bookings', 'trainer_hours')
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end
$$;

-- Usuario con cuenta vinculada (socio o entrenador).
create or replace function app.is_linked() returns boolean
  language sql stable security definer set search_path = public as
$$ select app.is_trainer() or app.current_member_id() is not null $$;
grant execute on function app.is_linked() to authenticated;

-- Entrenadores
create policy "trainers: leer" on public.trainers for select to authenticated using (true);
create policy "trainers: admin crea" on public.trainers for insert to authenticated with check (app.is_admin());
create policy "trainers: admin edita" on public.trainers for update to authenticated using (app.is_admin()) with check (app.is_admin());
create policy "trainers: admin borra" on public.trainers for delete to authenticated using (app.is_admin());

-- Rutinas
create policy "routines: leer" on public.routines for select to authenticated using (app.is_linked());
create policy "routines: entrenador crea" on public.routines for insert to authenticated with check (app.is_trainer());
create policy "routines: entrenador edita" on public.routines for update to authenticated using (app.is_trainer()) with check (app.is_trainer());
create policy "routines: entrenador borra" on public.routines for delete to authenticated using (app.is_trainer());

-- Socios
create policy "members: entrenador o el propio socio" on public.members for select to authenticated
  using (app.is_trainer() or user_id = auth.uid());
create policy "members: entrenador crea" on public.members for insert to authenticated with check (app.is_trainer());
create policy "members: entrenador edita" on public.members for update to authenticated using (app.is_trainer()) with check (app.is_trainer());
create policy "members: entrenador borra" on public.members for delete to authenticated using (app.is_trainer());

-- Agenda
create policy "appointments: leer" on public.appointments for select to authenticated
  using (app.is_trainer() or member_id = app.current_member_id());
create policy "appointments: entrenador crea" on public.appointments for insert to authenticated with check (app.is_trainer());
create policy "appointments: entrenador edita" on public.appointments for update to authenticated using (app.is_trainer()) with check (app.is_trainer());
create policy "appointments: entrenador borra" on public.appointments for delete to authenticated using (app.is_trainer());

-- Entrenamientos: el socio registra los suyos; el entrenador, los de cualquiera.
create policy "sessions: leer" on public.workout_sessions for select to authenticated
  using (app.is_trainer() or member_id = app.current_member_id());
create policy "sessions: registrar" on public.workout_sessions for insert to authenticated
  with check (app.is_trainer() or member_id = app.current_member_id());
create policy "sessions: entrenador edita" on public.workout_sessions for update to authenticated using (app.is_trainer()) with check (app.is_trainer());
create policy "sessions: entrenador borra" on public.workout_sessions for delete to authenticated using (app.is_trainer());

-- Evaluaciones InBody
create policy "evaluations: leer" on public.evaluations for select to authenticated
  using (app.is_trainer() or member_id = app.current_member_id());
create policy "evaluations: entrenador crea" on public.evaluations for insert to authenticated with check (app.is_trainer());
create policy "evaluations: entrenador edita" on public.evaluations for update to authenticated using (app.is_trainer()) with check (app.is_trainer());
create policy "evaluations: entrenador borra" on public.evaluations for delete to authenticated using (app.is_trainer());

-- Publicaciones
create policy "posts: leer" on public.posts for select to authenticated using (app.is_linked());
create policy "posts: publicar" on public.posts for insert to authenticated
  with check (app.is_linked() and user_id = auth.uid()
              and (member_id is null or member_id = app.current_member_id() or app.is_trainer()));
create policy "posts: autor edita" on public.posts for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "posts: autor o entrenador borra" on public.posts for delete to authenticated
  using (user_id = auth.uid() or app.is_trainer());

create policy "comments: leer" on public.post_comments for select to authenticated using (app.is_linked());
create policy "comments: comentar" on public.post_comments for insert to authenticated
  with check (app.is_linked() and user_id = auth.uid());
create policy "comments: autor o entrenador borra" on public.post_comments for delete to authenticated
  using (user_id = auth.uid() or app.is_trainer());

create policy "likes: leer" on public.post_likes for select to authenticated using (app.is_linked());
create policy "likes: dar" on public.post_likes for insert to authenticated with check (app.is_linked() and user_id = auth.uid());
create policy "likes: quitar" on public.post_likes for delete to authenticated using (user_id = auth.uid());

-- Avisos
create policy "broadcasts: leer" on public.broadcasts for select to authenticated using (app.is_linked());
create policy "broadcasts: entrenador publica" on public.broadcasts for insert to authenticated with check (app.is_trainer());
create policy "broadcasts: entrenador edita" on public.broadcasts for update to authenticated using (app.is_trainer()) with check (app.is_trainer());
create policy "broadcasts: entrenador borra" on public.broadcasts for delete to authenticated using (app.is_trainer());

create policy "reads: propios" on public.broadcast_reads for select to authenticated using (user_id = auth.uid());
create policy "reads: marcar" on public.broadcast_reads for insert to authenticated with check (user_id = auth.uid());
create policy "reads: desmarcar" on public.broadcast_reads for delete to authenticated using (user_id = auth.uid());

-- Fitcoins
create policy "fitcoins: leer" on public.fitcoin_transactions for select to authenticated
  using (app.is_trainer() or member_id = app.current_member_id());
create policy "fitcoins: ganar o canjear" on public.fitcoin_transactions for insert to authenticated
  with check (app.is_trainer() or (member_id = app.current_member_id() and user_id = auth.uid()));
create policy "fitcoins: entrenador corrige" on public.fitcoin_transactions for delete to authenticated using (app.is_trainer());

-- Agenda de evaluaciones: la administra el equipo; cada socio ve las suyas.
create policy "eval_bookings: leer" on public.evaluation_bookings for select to authenticated
  using (app.is_trainer() or member_id = app.current_member_id());
create policy "eval_bookings: entrenador crea" on public.evaluation_bookings for insert to authenticated with check (app.is_trainer());
create policy "eval_bookings: entrenador edita" on public.evaluation_bookings for update to authenticated using (app.is_trainer()) with check (app.is_trainer());
create policy "eval_bookings: entrenador borra" on public.evaluation_bookings for delete to authenticated using (app.is_trainer());

-- Horario de evaluaciones: el equipo lo ve; cada profesor edita el suyo y el administrador, el de todos.
create policy "trainer_hours: leer" on public.trainer_hours for select to authenticated using (app.is_trainer());
create policy "trainer_hours: crea" on public.trainer_hours for insert to authenticated
  with check (trainer_id = app.current_trainer_id() or app.is_admin());
create policy "trainer_hours: edita" on public.trainer_hours for update to authenticated
  using (trainer_id = app.current_trainer_id() or app.is_admin())
  with check (trainer_id = app.current_trainer_id() or app.is_admin());
create policy "trainer_hours: borra" on public.trainer_hours for delete to authenticated
  using (trainer_id = app.current_trainer_id() or app.is_admin());

-- Clases grupales: todos las ven; el equipo las crea y edita.
create policy "classes: leer" on public.group_classes for select to authenticated using (app.is_linked());
create policy "classes: entrenador crea" on public.group_classes for insert to authenticated with check (app.is_trainer());
create policy "classes: entrenador edita" on public.group_classes for update to authenticated using (app.is_trainer()) with check (app.is_trainer());
create policy "classes: entrenador borra" on public.group_classes for delete to authenticated using (app.is_trainer());

-- Reservas: cada socio reserva y cancela las suyas; el equipo ve y ajusta todas.
create policy "class_bookings: leer" on public.class_bookings for select to authenticated
  using (app.is_trainer() or member_id = app.current_member_id());
create policy "class_bookings: reservar" on public.class_bookings for insert to authenticated
  with check (app.is_trainer() or member_id = app.current_member_id());
create policy "class_bookings: cancelar" on public.class_bookings for delete to authenticated
  using (app.is_trainer() or member_id = app.current_member_id());

-- -----------------------------------------------------------------------------
-- Primer entrenador (administrador)
--
-- Después de ejecutar este archivo, registra al administrador con tu correo
-- (cambia los datos y ejecútalo una vez). Luego crea tu cuenta en la app con
-- ese mismo correo:
--
--   insert into public.trainers (name, email, specialty, is_admin)
--   values ('Tu nombre', 'tu-correo@ejemplo.com', 'Preparación física', true);
-- -----------------------------------------------------------------------------
