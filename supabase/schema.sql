-- ============================================================================
-- TheBadminton — Idempotent Supabase / PostgreSQL Schema, Indexes, RLS & RPCs
-- Safe to run on both fresh databases and existing databases with live data.
-- Target workload: 70-100 concurrent players with strict double-booking guards.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. TABLES (Fresh install definitions)
-- ----------------------------------------------------------------------------

create table if not exists public.player_registry (
  id text primary key,
  name text not null,
  latest_skill numeric(3,1),
  last_seen timestamptz,
  total_visits int not null default 0,
  type text not null default 'Emp'
);

create table if not exists public.pending_queue (
  id text primary key,
  name text not null,
  skill numeric(3,1) not null,
  ts timestamptz not null default now(),
  type text not null default 'Emp',
  play_count int not null default 0
);

create table if not exists public.player_queue (
  id text primary key,
  name text not null,
  skill numeric(3,1) not null,
  ts timestamptz not null default now(),
  type text not null default 'Emp',
  play_count int not null default 0,
  is_paused boolean not null default false
);

create table if not exists public.active_courts (
  court text primary key,
  p1_id text,
  p1_name text,
  p1_skill numeric(3,1),
  p2_id text,
  p2_name text,
  p2_skill numeric(3,1),
  p3_id text,
  p3_name text,
  p3_skill numeric(3,1),
  p4_id text,
  p4_name text,
  p4_skill numeric(3,1),
  start_time timestamptz not null default now()
);

create table if not exists public.active_court_players (
  court text not null references public.active_courts(court) on delete cascade,
  slot smallint not null check (slot between 1 and 4),
  player_id text not null unique,
  primary key (court, slot)
);

create table if not exists public.manual_previews (
  id bigint generated always as identity primary key,
  court_name text not null unique,
  p1_id text not null,
  p2_id text not null,
  p3_id text not null,
  p4_id text not null,
  is_manual boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.match_logs (
  id bigint generated always as identity primary key,
  ts timestamptz not null default now(),
  action text not null,
  court text,
  player_id text,
  player_name text,
  skill numeric(3,1),
  match_group text,
  duration int,
  details text
);

create table if not exists public.push_subscriptions (
  user_id text primary key,
  player_id text,
  subscription jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists public.system_config (
  key text primary key,
  value text
);

create sequence if not exists public.guest_id_seq start with 90000001 increment by 1;

-- ----------------------------------------------------------------------------
-- 2. IDEMPOTENT UPGRADE BLOCK FOR EXISTING DATABASES
-- ----------------------------------------------------------------------------

-- Add missing columns safely
alter table public.player_registry add column if not exists type text not null default 'Emp';
alter table public.player_queue add column if not exists is_paused boolean not null default false;
alter table public.manual_previews add column if not exists is_manual boolean not null default true;
alter table public.manual_previews add column if not exists created_at timestamptz not null default now();
alter table public.push_subscriptions add column if not exists player_id text;
alter table public.push_subscriptions add column if not exists created_at timestamptz not null default now();

-- Normalize nulls before NOT NULL defaults on legacy rows
update public.player_registry set total_visits = 0 where total_visits is null;
alter table public.player_registry alter column total_visits set default 0;
alter table public.player_registry alter column total_visits set not null;

update public.pending_queue set play_count = 0 where play_count is null;
alter table public.pending_queue alter column play_count set default 0;
alter table public.pending_queue alter column play_count set not null;

update public.player_queue set play_count = 0 where play_count is null;
alter table public.player_queue alter column play_count set default 0;
alter table public.player_queue alter column play_count set not null;

-- Add identity PK to legacy match_logs if missing
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'match_logs' and column_name = 'id'
  ) then
    alter table public.match_logs add column id bigint generated always as identity;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.match_logs'::regclass and contype = 'p'
  ) then
    alter table public.match_logs add primary key (id);
  end if;
end $$;

-- Convert legacy integer skill columns to numeric(3,1) safely
do $$
declare
  rec record;
begin
  for rec in
    select * from (values
      ('player_registry', 'latest_skill'),
      ('pending_queue', 'skill'),
      ('player_queue', 'skill'),
      ('active_courts', 'p1_skill'),
      ('active_courts', 'p2_skill'),
      ('active_courts', 'p3_skill'),
      ('active_courts', 'p4_skill'),
      ('match_logs', 'skill')
    ) as t(tbl, col)
  loop
    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public'
        and table_name = rec.tbl
        and column_name = rec.col
        and data_type <> 'numeric'
    ) then
      execute format(
        'alter table public.%I alter column %I type numeric(3,1) using round(%I::numeric, 1)',
        rec.tbl, rec.col, rec.col
      );
    end if;
  end loop;
end $$;

-- Migrate legacy '(พัก)' suffix from player names into player_queue.is_paused
update public.player_queue
set is_paused = true,
    name = btrim(regexp_replace(name, '\s*\(พัก\)\s*', '', 'g'))
where name like '%(พัก)%';

update public.player_registry
set name = btrim(regexp_replace(name, '\s*\(พัก\)\s*', '', 'g'))
where name like '%(พัก)%';

-- Backfill player_registry.type from current queues where known
update public.player_registry pr
set type = pq.type
from public.player_queue pq
where pr.id = pq.id and pq.type in ('Emp', 'Guest');

update public.player_registry pr
set type = pd.type
from public.pending_queue pd
where pr.id = pd.id and pd.type in ('Emp', 'Guest');

-- Backfill push_subscriptions.player_id from user_id ('playerId::deviceKey')
update public.push_subscriptions
set player_id = split_part(user_id, '::', 1)
where player_id is null or player_id = '';

-- Keep push_subscriptions.player_id automatically populated on insert/update
create or replace function public.sync_push_subscription_player_id()
returns trigger
language plpgsql
as $$
begin
  if new.player_id is null or btrim(new.player_id) = '' then
    new.player_id := split_part(new.user_id, '::', 1);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_push_subscriptions_sync_player_id on public.push_subscriptions;
create trigger trg_push_subscriptions_sync_player_id
before insert or update on public.push_subscriptions
for each row execute function public.sync_push_subscription_player_id();

-- Deduplicate legacy manual_previews.court_name before enforcing unique constraint
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.manual_previews'::regclass
      and contype = 'u'
      and pg_get_constraintdef(oid) like '%(court_name)%'
  ) and not exists (
    select 1 from pg_indexes
    where schemaname = 'public'
      and tablename = 'manual_previews'
      and indexdef ilike '%unique%'
      and indexdef ilike '%(court_name)%'
  ) then
    delete from public.manual_previews a
    using public.manual_previews b
    where a.court_name = b.court_name
      and a.ctid < b.ctid;

    create unique index if not exists idx_manual_previews_court_name_uidx
      on public.manual_previews (court_name);
  end if;
end $$;

-- Backfill active_court_players from any currently active_courts rows
insert into public.active_court_players (court, slot, player_id)
select ac.court, s.slot, s.player_id
from public.active_courts ac
cross join lateral (values
  (1::smallint, ac.p1_id),
  (2::smallint, ac.p2_id),
  (3::smallint, ac.p3_id),
  (4::smallint, ac.p4_id)
) as s(slot, player_id)
where s.player_id is not null and btrim(s.player_id) <> ''
on conflict do nothing;

-- Sync guest_id_seq past any existing 8-digit 9xxxxxxx IDs in player_registry
do $$
declare
  v_max_guest bigint;
begin
  select max(id::bigint)
  into v_max_guest
  from public.player_registry
  where id ~ '^9[0-9]{7}$';

  if v_max_guest is not null and v_max_guest >= 90000001 then
    perform setval('public.guest_id_seq', v_max_guest, true);
  end if;
end $$;

-- Seed required system_config defaults without overwriting existing values
insert into public.system_config (key, value) values
  ('Courts', 'Court 1, Court 2'),
  ('Announcement', 'System Ready'),
  ('AutoMatch', 'false'),
  ('GlobalShowPreview', 'true'),
  ('EnableNotify', 'true'),
  ('PlayStartTime', '20:00'),
  ('PlayEndTime', '22:30'),
  ('MatchMode', 'smart'),
  ('AutoApprove', 'false'),
  ('EnforcePlayTime', 'false')
on conflict (key) do nothing;

-- Legacy helper retained for backward compatibility
create or replace function public.guest_counter()
returns int
language sql
stable
as $$
  select coalesce((select value::int from public.system_config where key = 'GUEST_COUNTER_LAST'), 0);
$$;

-- ----------------------------------------------------------------------------
-- 3. SECONDARY INDEXES (Hot Paths for 70-100 Concurrent Users)
-- ----------------------------------------------------------------------------

create index if not exists idx_match_logs_ts_desc
  on public.match_logs (ts desc);

create index if not exists idx_match_logs_player_action_ts
  on public.match_logs (player_id, action, ts desc);

create index if not exists idx_match_logs_match_group_ts_desc
  on public.match_logs (ts desc)
  where match_group is not null;

create index if not exists idx_player_queue_ts_asc
  on public.player_queue (ts asc);

create index if not exists idx_player_queue_paused_ts_asc
  on public.player_queue (is_paused, ts asc);

create index if not exists idx_pending_queue_ts_asc
  on public.pending_queue (ts asc);

create index if not exists idx_player_registry_total_visits_desc
  on public.player_registry (total_visits desc);

create index if not exists idx_player_registry_last_seen_desc
  on public.player_registry (last_seen desc);

create index if not exists idx_push_subscriptions_player_id
  on public.push_subscriptions (player_id);

create index if not exists idx_push_subscriptions_created_at_desc
  on public.push_subscriptions (created_at desc);

create index if not exists idx_manual_previews_created_at_asc
  on public.manual_previews (created_at asc);

-- ----------------------------------------------------------------------------
-- 4. ROW LEVEL SECURITY (RLS)
-- ----------------------------------------------------------------------------

alter table public.player_registry enable row level security;
alter table public.pending_queue enable row level security;
alter table public.player_queue enable row level security;
alter table public.active_courts enable row level security;
alter table public.active_court_players enable row level security;
alter table public.manual_previews enable row level security;
alter table public.match_logs enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.system_config enable row level security;

-- Public read-only SELECT policies ONLY for the 5 Realtime state tables
-- All writes and sensitive reads (player_registry, match_logs, push_subscriptions)
-- go exclusively through Next.js API routes using service_role.

drop policy if exists "public_read_system_config" on public.system_config;
create policy "public_read_system_config"
  on public.system_config for select
  to anon, authenticated
  using (true);

drop policy if exists "public_read_player_queue" on public.player_queue;
create policy "public_read_player_queue"
  on public.player_queue for select
  to anon, authenticated
  using (true);

drop policy if exists "public_read_pending_queue" on public.pending_queue;
create policy "public_read_pending_queue"
  on public.pending_queue for select
  to anon, authenticated
  using (true);

drop policy if exists "public_read_active_courts" on public.active_courts;
create policy "public_read_active_courts"
  on public.active_courts for select
  to anon, authenticated
  using (true);

drop policy if exists "public_read_manual_previews" on public.manual_previews;
create policy "public_read_manual_previews"
  on public.manual_previews for select
  to anon, authenticated
  using (true);

-- Explicitly drop any stray public policies on sensitive tables if previously created
drop policy if exists "public_read_player_registry" on public.player_registry;
drop policy if exists "public_read_match_logs" on public.match_logs;
drop policy if exists "public_read_push_subscriptions" on public.push_subscriptions;
drop policy if exists "public_read_active_court_players" on public.active_court_players;

-- ----------------------------------------------------------------------------
-- 5. SUPABASE REALTIME PUBLICATION (5 State Tables Only)
-- ----------------------------------------------------------------------------

do $$
declare
  v_tbl text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    -- Remove high-churn / sensitive tables to prevent Realtime storm
    foreach v_tbl in array array['match_logs', 'player_registry', 'push_subscriptions', 'active_court_players']
    loop
      if exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = v_tbl
      ) then
        execute format('alter publication supabase_realtime drop table public.%I', v_tbl);
      end if;
    end loop;

    -- Ensure the 5 public state tables are published
    foreach v_tbl in array array['active_courts', 'player_queue', 'pending_queue', 'manual_previews', 'system_config']
    loop
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = v_tbl
      ) then
        execute format('alter publication supabase_realtime add table public.%I', v_tbl);
      end if;
    end loop;
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 6. ATOMIC POSTGRESQL RPCs (Single Transaction + Row/Advisory Locks)
-- ----------------------------------------------------------------------------

-- 6.1 Check-in (atomic guest sequence, duplicate guard, optional auto-approve)
create or replace function public.rpc_checkin(
  p_id text,
  p_name text,
  p_skill numeric,
  p_is_guest boolean,
  p_auto_approve boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id text;
  v_input_name text := btrim(coalesce(p_name, ''));
  v_input_skill numeric(3,1) := round(greatest(1.0, least(5.0, coalesce(p_skill, 2.0))), 1);
  v_is_guest boolean := coalesce(p_is_guest, false);
  v_type text := case when coalesce(p_is_guest, false) then 'Guest' else 'Emp' end;
  v_existing record;
  v_is_returning boolean := false;
  v_final_name text;
  v_final_skill numeric(3,1);
  v_final_type text;
  v_should_approve boolean;
  v_today_start timestamptz;
  v_today_plays int := 0;
  v_attempts int := 0;
begin
  if v_is_guest then
    if v_input_name = '' then
      return jsonb_build_object(
        'ok', false,
        'error', 'INVALID_NAME',
        'message', 'กรุณากรอกชื่อผู้เล่น (Guest)'
      );
    end if;

    loop
      v_attempts := v_attempts + 1;
      if v_attempts > 100 then
        return jsonb_build_object(
          'ok', false,
          'error', 'GUEST_ID_EXHAUSTED',
          'message', 'ไม่สามารถสร้างรหัส Guest ได้ในขณะนี้'
        );
      end if;

      v_id := nextval('public.guest_id_seq')::text;
      exit when not exists (select 1 from public.player_registry where id = v_id)
            and not exists (select 1 from public.pending_queue where id = v_id)
            and not exists (select 1 from public.player_queue where id = v_id)
            and not exists (select 1 from public.active_court_players where player_id = v_id);
    end loop;
  else
    v_id := btrim(coalesce(p_id, ''));
    if v_id !~ '^[0-9]{3,}$' then
      return jsonb_build_object(
        'ok', false,
        'error', 'INVALID_ID',
        'message', 'กรุณากรอกรหัสพนักงาน (Employee ID) เป็นตัวเลข ไม่ต่ำกว่า 3 หลัก'
      );
    end if;
  end if;

  -- Serialize concurrent check-ins for the same player ID
  perform pg_advisory_xact_lock(hashtext('checkin:' || v_id));

  -- Check active presence across playing, waiting, pending
  if exists (
    select 1 from public.active_court_players where player_id = v_id
  ) or exists (
    select 1 from public.active_courts
    where p1_id = v_id or p2_id = v_id or p3_id = v_id or p4_id = v_id
  ) then
    return jsonb_build_object(
      'ok', false,
      'id', v_id,
      'status', 'already_active',
      'error', 'ALREADY_PLAYING',
      'message', format('รหัส %s กำลังอยู่ในสนามแล้ว', v_id)
    );
  end if;

  if exists (select 1 from public.player_queue where id = v_id) then
    return jsonb_build_object(
      'ok', false,
      'id', v_id,
      'status', 'already_active',
      'error', 'ALREADY_WAITING',
      'message', format('รหัส %s อยู่ในคิวรอแล้ว', v_id)
    );
  end if;

  if exists (select 1 from public.pending_queue where id = v_id) then
    return jsonb_build_object(
      'ok', false,
      'id', v_id,
      'status', 'already_active',
      'error', 'ALREADY_PENDING',
      'message', format('รหัส %s รอแอดมินอนุมัติอยู่แล้ว', v_id)
    );
  end if;

  -- Lookup registry (preserve admin-assigned decimal skill & canonical name)
  select id, name, latest_skill, type
  into v_existing
  from public.player_registry
  where id = v_id
  for update;

  if found then
    v_is_returning := true;
    v_final_name := coalesce(nullif(btrim(v_existing.name), ''), v_input_name);
    v_final_skill := coalesce(v_existing.latest_skill, v_input_skill);
    v_final_type := case when v_is_guest then 'Guest' else coalesce(nullif(v_existing.type, ''), 'Emp') end;

    update public.player_registry
    set last_seen = now(),
        type = v_final_type
    where id = v_id;
  else
    if v_input_name = '' then
      return jsonb_build_object(
        'ok', false,
        'error', 'INVALID_NAME',
        'message', 'กรุณากรอกชื่อผู้เล่น'
      );
    end if;

    v_final_name := v_input_name;
    v_final_skill := v_input_skill;
    v_final_type := v_type;

    insert into public.player_registry (id, name, latest_skill, last_seen, total_visits, type)
    values (v_id, v_final_name, v_final_skill, now(), 0, v_final_type);
  end if;

  -- Compute today's completed play count in Asia/Bangkok timezone
  v_today_start := (date_trunc('day', now() at time zone 'Asia/Bangkok') at time zone 'Asia/Bangkok');
  select count(*)::int
  into v_today_plays
  from public.match_logs
  where player_id = v_id
    and action = 'End Match'
    and ts >= v_today_start;

  -- Auto-approve into waiting queue when global AutoApprove is on,
  -- or when p_auto_approve is true for a returning player in player_registry
  v_should_approve := coalesce((select value = 'true' from public.system_config where key = 'AutoApprove'), false)
    or (coalesce(p_auto_approve, false) and v_is_returning);

  if v_should_approve then
    insert into public.player_queue (id, name, skill, ts, type, play_count, is_paused)
    values (v_id, v_final_name, v_final_skill, now(), v_final_type, v_today_plays, false);

    insert into public.match_logs (ts, action, player_id, player_name, skill, duration, details)
    values (now(), 'Join Queue', v_id, v_final_name, v_final_skill, 0, 'Auto-approved check-in');

    return jsonb_build_object(
      'ok', true,
      'id', v_id,
      'name', v_final_name,
      'skill', v_final_skill,
      'type', v_final_type,
      'status', 'waiting',
      'is_returning', v_is_returning,
      'message', format('เข้าคิวรอเรียบร้อย (%s)', v_id)
    );
  else
    insert into public.pending_queue (id, name, skill, ts, type, play_count)
    values (v_id, v_final_name, v_final_skill, now(), v_final_type, v_today_plays);

    insert into public.match_logs (ts, action, player_id, player_name, skill, duration, details)
    values (now(), 'Check-in', v_id, v_final_name, v_final_skill, 0, 'Pending admin approval');

    return jsonb_build_object(
      'ok', true,
      'id', v_id,
      'name', v_final_name,
      'skill', v_final_skill,
      'type', v_final_type,
      'status', 'pending',
      'is_returning', v_is_returning,
      'message', format('รอแอดมินยืนยัน (%s)', v_id)
    );
  end if;
exception
  when unique_violation then
    return jsonb_build_object(
      'ok', false,
      'id', v_id,
      'status', 'already_active',
      'error', 'CONFLICT',
      'message', format('รหัส %s อยู่ในระบบแล้ว', v_id)
    );
end;
$$;

-- 6.2 Approve players (single or bulk) in 1 atomic transaction
create or replace function public.rpc_approve_players(
  p_ids text[]
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today_start timestamptz;
  v_approved_ids text[];
  v_count int := 0;
begin
  if p_ids is null or array_length(p_ids, 1) is null then
    return jsonb_build_object(
      'ok', false,
      'error', 'EMPTY_IDS',
      'message', 'ไม่มีรายชื่อที่ต้องการอนุมัติ',
      'approved_count', 0,
      'approved_ids', '[]'::jsonb
    );
  end if;

  v_today_start := (date_trunc('day', now() at time zone 'Asia/Bangkok') at time zone 'Asia/Bangkok');

  with ordered_input as (
    select id, min(ord) as ord
    from unnest(p_ids) with ordinality as u(id, ord)
    where id is not null and btrim(id) <> ''
    group by id
  ),
  moved as (
    delete from public.pending_queue pq
    using ordered_input oi
    where pq.id = oi.id
      and not exists (select 1 from public.active_court_players acp where acp.player_id = pq.id)
    returning pq.id, pq.name, pq.skill, pq.type, pq.play_count, oi.ord
  ),
  play_counts as (
    select ml.player_id, count(*)::int as cnt
    from public.match_logs ml
    where ml.player_id in (select id from moved)
      and ml.action = 'End Match'
      and ml.ts >= v_today_start
    group by ml.player_id
  ),
  inserted as (
    insert into public.player_queue (id, name, skill, ts, type, play_count, is_paused)
    select
      m.id,
      m.name,
      m.skill,
      now() + ((m.ord - 1) * interval '1 millisecond'),
      coalesce(nullif(m.type, ''), 'Emp'),
      greatest(coalesce(m.play_count, 0), coalesce(pc.cnt, 0)),
      false
    from moved m
    left join play_counts pc on pc.player_id = m.id
    on conflict (id) do nothing
    returning id, name, skill
  ),
  logged as (
    insert into public.match_logs (ts, action, player_id, player_name, skill, duration)
    select now(), 'Join Queue', ins.id, ins.name, ins.skill, 0
    from inserted ins
    returning player_id
  )
  select coalesce(array_agg(player_id), array[]::text[]), count(*)::int
  into v_approved_ids, v_count
  from logged;

  if v_count = 0 then
    return jsonb_build_object(
      'ok', false,
      'error', 'NOT_FOUND',
      'message', 'ไม่พบผู้เล่นใน Pending Queue หรือถูกอนุมัติไปแล้ว',
      'approved_count', 0,
      'approved_ids', '[]'::jsonb
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'approved_count', v_count,
    'approved_ids', to_jsonb(v_approved_ids)
  );
end;
$$;

-- 6.3 Start match (atomic court allocation + UNIQUE(player_id) double-booking guard)
create or replace function public.rpc_start_match(
  p_court text,
  p_player_ids text[],
  p_manual_preview_id bigint default null,
  p_manual_court_name text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_unique_count int;
  v_target_court text;
  v_requested_court text := btrim(coalesce(p_court, ''));
  v_courts_raw text;
  v_court_list text[];
  v_candidate_court text;
  v_match_group text;
  v_p1 record;
  v_p2 record;
  v_p3 record;
  v_p4 record;
  v_locked_count int;
  v_paused_count int;
  v_next_waiting jsonb;
begin
  if p_player_ids is null or array_length(p_player_ids, 1) <> 4 then
    return jsonb_build_object(
      'ok', false,
      'error', 'INVALID_PLAYERS',
      'message', 'กรุณาเลือกผู้เล่น 4 คนที่ไม่ซ้ำกัน'
    );
  end if;

  select count(distinct x)::int
  into v_unique_count
  from unnest(p_player_ids) as x
  where x is not null and btrim(x) <> '';

  if v_unique_count <> 4 then
    return jsonb_build_object(
      'ok', false,
      'error', 'DUPLICATE_PLAYERS',
      'message', 'กรุณาเลือกผู้เล่น 4 คนที่ไม่ซ้ำกัน'
    );
  end if;

  -- Serialize match starts to eliminate court/player race conditions and deadlocks
  perform pg_advisory_xact_lock(hashtext('start_match_global'));

  -- Lock active_courts and the 4 player_queue rows in deterministic order
  perform 1 from public.active_courts for update;
  perform 1 from public.player_queue where id = any(p_player_ids) order by id for update;

  select
    count(*)::int,
    count(*) filter (where is_paused or name like '%(พัก)%')::int
  into v_locked_count, v_paused_count
  from public.player_queue
  where id = any(p_player_ids);

  -- Ensure none of the 4 players are already on any active court
  if exists (
    select 1 from public.active_court_players where player_id = any(p_player_ids)
  ) or exists (
    select 1 from public.active_courts
    where p1_id = any(p_player_ids)
       or p2_id = any(p_player_ids)
       or p3_id = any(p_player_ids)
       or p4_id = any(p_player_ids)
  ) then
    return jsonb_build_object(
      'ok', false,
      'error', 'PLAYER_ALREADY_PLAYING',
      'message', 'มีผู้เล่นบางคนกำลังเล่นอยู่บนคอร์ทแล้ว โปรดรีเฟรชหน้าจอ'
    );
  end if;

  if v_locked_count <> 4 then
    return jsonb_build_object(
      'ok', false,
      'error', 'PLAYERS_NOT_IN_QUEUE',
      'message', 'ดึงข้อมูลผู้เล่นไม่ครบ (อาจถูกดึงลงคอร์ทหรือออกจากคิวไปแล้ว)'
    );
  end if;

  if v_paused_count > 0 then
    return jsonb_build_object(
      'ok', false,
      'error', 'PLAYER_PAUSED',
      'message', 'มีผู้เล่นบางคนกำลังพักคิวอยู่'
    );
  end if;

  -- Resolve target court: requested court if free, else first free court in system_config.Courts
  select value into v_courts_raw from public.system_config where key = 'Courts';
  select coalesce(array_agg(btrim(c)), array['Court 1', 'Court 2'])
  into v_court_list
  from unnest(string_to_array(coalesce(nullif(v_courts_raw, ''), 'Court 1, Court 2'), ',')) as c
  where btrim(c) <> '';

  if v_requested_court <> ''
     and v_requested_court = any(v_court_list)
     and not exists (
    select 1 from public.active_courts where court = v_requested_court
  ) then
    v_target_court := v_requested_court;
  else
    foreach v_candidate_court in array v_court_list
    loop
      if not exists (select 1 from public.active_courts where court = v_candidate_court) then
        v_target_court := v_candidate_court;
        exit;
      end if;
    end loop;
  end if;

  if v_target_court is null then
    return jsonb_build_object(
      'ok', false,
      'error', 'NO_COURT_AVAILABLE',
      'message', 'ไม่มีคอร์ทว่างแล้ว'
    );
  end if;

  -- Preserve exact slot order: [p1, p2] vs [p3, p4]
  select id, name, skill, type into v_p1 from public.player_queue where id = p_player_ids[1];
  select id, name, skill, type into v_p2 from public.player_queue where id = p_player_ids[2];
  select id, name, skill, type into v_p3 from public.player_queue where id = p_player_ids[3];
  select id, name, skill, type into v_p4 from public.player_queue where id = p_player_ids[4];

  v_match_group := gen_random_uuid()::text;

  -- Insert court and enforce DB-level UNIQUE(player_id) via active_court_players
  insert into public.active_courts (
    court,
    p1_id, p1_name, p1_skill,
    p2_id, p2_name, p2_skill,
    p3_id, p3_name, p3_skill,
    p4_id, p4_name, p4_skill,
    start_time
  ) values (
    v_target_court,
    v_p1.id, v_p1.name, v_p1.skill,
    v_p2.id, v_p2.name, v_p2.skill,
    v_p3.id, v_p3.name, v_p3.skill,
    v_p4.id, v_p4.name, v_p4.skill,
    now()
  );

  insert into public.active_court_players (court, slot, player_id) values
    (v_target_court, 1, v_p1.id),
    (v_target_court, 2, v_p2.id),
    (v_target_court, 3, v_p3.id),
    (v_target_court, 4, v_p4.id);

  -- Persist canonical player types in registry so finish never guesses from ID prefix
  update public.player_registry pr
  set type = v.ptype
  from (values
    (v_p1.id, coalesce(nullif(v_p1.type, ''), 'Emp')),
    (v_p2.id, coalesce(nullif(v_p2.type, ''), 'Emp')),
    (v_p3.id, coalesce(nullif(v_p3.type, ''), 'Emp')),
    (v_p4.id, coalesce(nullif(v_p4.type, ''), 'Emp'))
  ) as v(pid, ptype)
  where pr.id = v.pid;

  -- Remove from waiting queue
  delete from public.player_queue where id = any(p_player_ids);

  -- Clean up matching manual preview(s) and any stale previews containing these 4 players
  -- Cast id::text so this works whether manual_previews.id is uuid or bigint
  delete from public.manual_previews
  where (p_manual_preview_id is not null and id::text = p_manual_preview_id::text)
     or (p_manual_court_name is not null and court_name = p_manual_court_name)
     or court_name = v_target_court
     or p1_id = any(p_player_ids)
     or p2_id = any(p_player_ids)
     or p3_id = any(p_player_ids)
     or p4_id = any(p_player_ids);

  -- Write Start Match logs with match_group UUID
  insert into public.match_logs (ts, action, court, player_id, player_name, skill, match_group, duration) values
    (now(), 'Start Match', v_target_court, v_p1.id, v_p1.name, v_p1.skill, v_match_group, 0),
    (now(), 'Start Match', v_target_court, v_p2.id, v_p2.name, v_p2.skill, v_match_group, 0),
    (now(), 'Start Match', v_target_court, v_p3.id, v_p3.name, v_p3.skill, v_match_group, 0),
    (now(), 'Start Match', v_target_court, v_p4.id, v_p4.name, v_p4.skill, v_match_group, 0);

  -- Return next 4 non-paused waiting players ordered by ts ASC for warm-up push
  select coalesce(jsonb_agg(to_jsonb(nw)), '[]'::jsonb)
  into v_next_waiting
  from (
    select id, name, skill, ts
    from public.player_queue
    where not is_paused and name not like '%(พัก)%'
    order by ts asc, id asc
    limit 4
  ) nw;

  return jsonb_build_object(
    'ok', true,
    'court', v_target_court,
    'match_group', v_match_group,
    'players', jsonb_build_array(
      jsonb_build_object('id', v_p1.id, 'name', v_p1.name, 'skill', v_p1.skill, 'type', v_p1.type),
      jsonb_build_object('id', v_p2.id, 'name', v_p2.name, 'skill', v_p2.skill, 'type', v_p2.type),
      jsonb_build_object('id', v_p3.id, 'name', v_p3.name, 'skill', v_p3.skill, 'type', v_p3.type),
      jsonb_build_object('id', v_p4.id, 'name', v_p4.name, 'skill', v_p4.skill, 'type', v_p4.type)
    ),
    'next_waiting', v_next_waiting
  );
exception
  when unique_violation then
    return jsonb_build_object(
      'ok', false,
      'error', 'CONFLICT',
      'message', 'คอร์ทหรือผู้เล่นถูกจัดลงสนามไปแล้วโดยคำสั่งอื่น'
    );
end;
$$;

-- 6.4 Finish match (atomic DELETE-first double-click guard, accurate play_count & total_visits)
create or replace function public.rpc_finish_match(
  p_court text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_court public.active_courts%rowtype;
  v_duration int;
  v_today_start timestamptz;
  v_finished_players jsonb := '[]'::jsonb;
  v_next_waiting jsonb;
  v_p record;
  v_prev_count int;
  v_new_play_count int;
  v_player_type text;
  v_slot_idx int := 0;
begin
  -- Statement #1: atomic DELETE RETURNING prevents double-finish & cascades active_court_players
  delete from public.active_courts
  where court = p_court
  returning * into v_court;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', 'COURT_NOT_FOUND',
      'message', 'ไม่พบคอร์ทที่กำลังเล่นอยู่ (อาจจบแมตช์ไปแล้ว)'
    );
  end if;

  v_duration := greatest(1, floor(extract(epoch from (now() - v_court.start_time)) / 60.0)::int);
  v_today_start := (date_trunc('day', now() at time zone 'Asia/Bangkok') at time zone 'Asia/Bangkok');

  for v_p in
    select slot, id, name, skill
    from (values
      (1, v_court.p1_id, v_court.p1_name, v_court.p1_skill),
      (2, v_court.p2_id, v_court.p2_name, v_court.p2_skill),
      (3, v_court.p3_id, v_court.p3_name, v_court.p3_skill),
      (4, v_court.p4_id, v_court.p4_name, v_court.p4_skill)
    ) as t(slot, id, name, skill)
    where id is not null and btrim(id) <> ''
    order by slot asc
  loop
    v_slot_idx := v_slot_idx + 1;

    -- Count today's finished games BEFORE inserting the new End Match log (fixes off-by-one)
    select count(*)::int
    into v_prev_count
    from public.match_logs
    where player_id = v_p.id
      and action = 'End Match'
      and ts >= v_today_start;

    v_new_play_count := v_prev_count + 1;

    -- Insert End Match log
    insert into public.match_logs (ts, action, court, player_id, player_name, skill, duration)
    values (now(), 'End Match', v_court.court, v_p.id, v_p.name, v_p.skill, v_duration);

    -- Atomic total_visits increment and preserve canonical player type
    insert into public.player_registry (id, name, latest_skill, last_seen, total_visits, type)
    values (v_p.id, coalesce(v_p.name, v_p.id), v_p.skill, now(), 1, 'Emp')
    on conflict (id) do update
      set total_visits = coalesce(public.player_registry.total_visits, 0) + 1,
          last_seen = now()
    returning coalesce(nullif(type, ''), 'Emp') into v_player_type;

    -- Re-queue at back of player_queue preserving exact type (no startsWith('9') guess)
    insert into public.player_queue (id, name, skill, ts, type, play_count, is_paused)
    values (
      v_p.id,
      coalesce(v_p.name, v_p.id),
      coalesce(v_p.skill, 2.0),
      now() + ((v_slot_idx - 1) * interval '1 millisecond'),
      v_player_type,
      v_new_play_count,
      false
    )
    on conflict (id) do update
      set name = excluded.name,
          skill = excluded.skill,
          ts = excluded.ts,
          type = excluded.type,
          play_count = excluded.play_count,
          is_paused = false;

    v_finished_players := v_finished_players || jsonb_build_array(
      jsonb_build_object(
        'id', v_p.id,
        'name', v_p.name,
        'skill', v_p.skill,
        'type', v_player_type,
        'play_count', v_new_play_count
      )
    );
  end loop;

  -- Return next 4 non-paused waiting players ordered by ts ASC (fixes legacy order-by-id bug)
  select coalesce(jsonb_agg(to_jsonb(nw)), '[]'::jsonb)
  into v_next_waiting
  from (
    select id, name, skill, ts
    from public.player_queue
    where not is_paused and name not like '%(พัก)%'
    order by ts asc, id asc
    limit 4
  ) nw;

  return jsonb_build_object(
    'ok', true,
    'court', v_court.court,
    'duration', v_duration,
    'finished_players', v_finished_players,
    'next_waiting', v_next_waiting
  );
end;
$$;

-- 6.5 Reorder waiting queue on column `ts` (supports up/down and optional target swap)
create or replace function public.rpc_reorder_queue(
  p_player_id text,
  p_direction text,
  p_target_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cur record;
  v_other record;
  v_dir text := lower(btrim(coalesce(p_direction, '')));
  v_new_cur_ts timestamptz;
  v_new_other_ts timestamptz;
begin
  perform pg_advisory_xact_lock(hashtext('reorder_queue'));

  select id, ts into v_cur
  from public.player_queue
  where id = p_player_id
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', 'PLAYER_NOT_FOUND',
      'message', 'ไม่พบผู้เล่นในคิวรอ'
    );
  end if;

  if p_target_id is not null and btrim(p_target_id) <> '' then
    select id, ts into v_other
    from public.player_queue
    where id = p_target_id
    for update;
  elsif v_dir = 'up' then
    select id, ts into v_other
    from public.player_queue
    where (ts < v_cur.ts) or (ts = v_cur.ts and id < v_cur.id)
    order by ts desc, id desc
    limit 1
    for update;
  elsif v_dir = 'down' then
    select id, ts into v_other
    from public.player_queue
    where (ts > v_cur.ts) or (ts = v_cur.ts and id > v_cur.id)
    order by ts asc, id asc
    limit 1
    for update;
  else
    return jsonb_build_object(
      'ok', false,
      'error', 'INVALID_DIRECTION',
      'message', 'direction ต้องเป็น up หรือ down (หรือระบุ p_target_id)'
    );
  end if;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', 'AT_BOUNDARY',
      'message', 'ไม่สามารถเลื่อนลำดับได้มากกว่านี้แล้ว'
    );
  end if;

  if v_cur.ts = v_other.ts then
    if v_dir = 'up' then
      v_new_cur_ts := v_other.ts - interval '1 millisecond';
      v_new_other_ts := v_other.ts;
    else
      v_new_cur_ts := v_other.ts + interval '1 millisecond';
      v_new_other_ts := v_other.ts;
    end if;
  else
    v_new_cur_ts := v_other.ts;
    v_new_other_ts := v_cur.ts;
  end if;

  update public.player_queue set ts = v_new_cur_ts where id = v_cur.id;
  update public.player_queue set ts = v_new_other_ts where id = v_other.id;

  return jsonb_build_object(
    'ok', true,
    'player_id', v_cur.id,
    'swapped_with', v_other.id,
    'direction', nullif(v_dir, '')
  );
end;
$$;

-- 6.6 Reset Day (atomic clear of all ephemeral session tables)
create or replace function public.rpc_reset_day()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_courts int;
  v_waiting int;
  v_pending int;
  v_previews int;
begin
  perform pg_advisory_xact_lock(hashtext('start_match_global'));

  -- Always include WHERE true to satisfy Supabase pg_safeupdate
  delete from public.active_court_players where true;
  delete from public.active_courts where true;
  get diagnostics v_courts = row_count;

  delete from public.player_queue where true;
  get diagnostics v_waiting = row_count;

  delete from public.pending_queue where true;
  get diagnostics v_pending = row_count;

  delete from public.manual_previews where true;
  get diagnostics v_previews = row_count;

  insert into public.system_config (key, value)
  values ('GUEST_COUNTER_LAST', '0')
  on conflict (key) do update set value = '0';

  return jsonb_build_object(
    'ok', true,
    'cleared', jsonb_build_object(
      'active_courts', v_courts,
      'player_queue', v_waiting,
      'pending_queue', v_pending,
      'manual_previews', v_previews
    )
  );
end;
$$;

-- 6.7 Analytics Summary (in-DB aggregation, bypasses PostgREST 1,000-row cap)
create or replace function public.rpc_analytics_summary(
  p_start timestamptz,
  p_end timestamptz
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_start timestamptz := coalesce(p_start, (date_trunc('day', now() at time zone 'Asia/Bangkok') at time zone 'Asia/Bangkok'));
  v_end timestamptz := coalesce(p_end, now());
  v_total_matches int := 0;
  v_total_players int := 0;
  v_avg_duration int := 0;
  v_court_usage jsonb := '[]'::jsonb;
  v_top_players jsonb := '[]'::jsonb;
  v_recent_logs jsonb := '[]'::jsonb;
begin
  -- Total unique matches started (uses match_group UUID when present, minute bucket fallback for legacy rows)
  select count(distinct coalesce(
    match_group,
    coalesce(court, '') || '_' || to_char(ts at time zone 'Asia/Bangkok', 'YYYY-MM-DD HH24:MI')
  ))::int
  into v_total_matches
  from public.match_logs
  where ts >= v_start
    and ts <= v_end
    and (lower(action) like '%start%' or action like '%ลงสนาม%');

  -- Unique active players in range
  select count(distinct coalesce(nullif(btrim(player_id), ''), nullif(btrim(player_name), '')))::int
  into v_total_players
  from public.match_logs
  where ts >= v_start
    and ts <= v_end
    and coalesce(nullif(btrim(player_id), ''), nullif(btrim(player_name), '')) is not null;

  -- Average completed match duration (minutes)
  select coalesce(round(avg(duration))::int, 0)
  into v_avg_duration
  from public.match_logs
  where ts >= v_start
    and ts <= v_end
    and duration is not null
    and duration > 0;

  -- Per-court usage breakdown
  select coalesce(jsonb_agg(to_jsonb(cu)), '[]'::jsonb)
  into v_court_usage
  from (
    select
      court,
      count(distinct coalesce(
        match_group,
        court || '_' || to_char(ts at time zone 'Asia/Bangkok', 'YYYY-MM-DD HH24:MI')
      )) filter (where lower(action) like '%start%' or action like '%ลงสนาม%')::int as matches,
      coalesce(round(avg(duration) filter (where duration is not null and duration > 0))::int, 0) as "avgDuration"
    from public.match_logs
    where ts >= v_start
      and ts <= v_end
      and court is not null
      and btrim(court) <> ''
    group by court
    order by matches desc, court asc
  ) cu;

  -- All-time top 10 players
  select coalesce(jsonb_agg(to_jsonb(tp)), '[]'::jsonb)
  into v_top_players
  from (
    select id, name, latest_skill, total_visits, last_seen, type
    from public.player_registry
    order by total_visits desc, last_seen desc nulls last
    limit 10
  ) tp;

  -- Latest 50 logs in range
  select coalesce(jsonb_agg(to_jsonb(rl)), '[]'::jsonb)
  into v_recent_logs
  from (
    select id, ts, action, court, player_id, player_name, skill, match_group, duration, details
    from public.match_logs
    where ts >= v_start
      and ts <= v_end
    order by ts desc, id desc
    limit 50
  ) rl;

  return jsonb_build_object(
    'ok', true,
    'totalMatches', v_total_matches,
    'totalPlayers', v_total_players,
    'avgDuration', v_avg_duration,
    'courtUsage', v_court_usage,
    'topPlayers', v_top_players,
    'recentLogs', v_recent_logs
  );
end;
$$;

-- Restrict RPC execution strictly to service_role (prevent direct anon RPC calls)
revoke all on function public.rpc_checkin(text, text, numeric, boolean, boolean) from public, anon, authenticated;
revoke all on function public.rpc_approve_players(text[]) from public, anon, authenticated;
revoke all on function public.rpc_start_match(text, text[], bigint, text) from public, anon, authenticated;
revoke all on function public.rpc_finish_match(text) from public, anon, authenticated;
revoke all on function public.rpc_reorder_queue(text, text, text) from public, anon, authenticated;
revoke all on function public.rpc_reset_day() from public, anon, authenticated;
revoke all on function public.rpc_analytics_summary(timestamptz, timestamptz) from public, anon, authenticated;

grant execute on function public.rpc_checkin(text, text, numeric, boolean, boolean) to service_role;
grant execute on function public.rpc_approve_players(text[]) to service_role;
grant execute on function public.rpc_start_match(text, text[], bigint, text) to service_role;
grant execute on function public.rpc_finish_match(text) to service_role;
grant execute on function public.rpc_reorder_queue(text, text, text) to service_role;
grant execute on function public.rpc_reset_day() to service_role;
grant execute on function public.rpc_analytics_summary(timestamptz, timestamptz) to service_role;
