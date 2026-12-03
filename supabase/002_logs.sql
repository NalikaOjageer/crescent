-- =====================================================================
-- Crescent: update 2 — the "logs" table (feeds, diapers, sleep, and later
-- growth and health).
-- Run this ONCE in Supabase → SQL Editor → New query → Run, after
-- schema.sql. Run it in the test project first, then the real one.
-- =====================================================================

-- One row per thing that happened: a bottle, a nap, a diaper change...
-- `kind` says what it is; `details` holds the extra facts for that kind,
-- for example {"milk": "formula", "ml": 150} for a bottle.
create table public.logs (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null references public.families on delete cascade,
  child_id    uuid not null,
  kind        text not null check (kind in (
                'bottle', 'breast', 'solids', 'pump',          -- Feed tab
                'diaper',                                     -- Diaper tab
                'sleep',                                      -- Sleep tab
                'growth',                                     -- Growth tab (update B)
                'medicine', 'temperature', 'symptom', 'doctor', 'vaccine' -- Health tab (update B)
              )),
  started_at  timestamptz not null,
  -- Empty while a timer (sleep, breastfeed) is still running.
  ended_at    timestamptz check (ended_at is null or ended_at >= started_at),
  details     jsonb not null default '{}'
              check (jsonb_typeof(details) = 'object' and pg_column_size(details) <= 4000),
  note        text check (note is null or char_length(note) <= 2000),
  logged_by   uuid not null default auth.uid() references auth.users,
  -- Where an entry came from, e.g. 'nara' plus Nara's own id, so an import
  -- can never add the same entry twice.
  source      text,
  source_key  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  -- A log can only point at a child from the SAME family.
  foreign key (child_id, family_id) references public.children (id, family_id) on delete cascade,
  unique (family_id, source_key)
);

create index logs_child_time_idx on public.logs (child_id, started_at desc);

-- At most one running sleep and one running breastfeed per child, so two
-- phones can't start the same timer twice.
create unique index logs_one_running_sleep  on public.logs (child_id) where kind = 'sleep'  and ended_at is null;
create unique index logs_one_running_breast on public.logs (child_id) where kind = 'breast' and ended_at is null;

create trigger logs_touch before update on public.logs
for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------
-- Security: the same rules as milestones. Only members of the family can
-- see or change its logs; "logged_by" is always the person saving it.
-- ---------------------------------------------------------------------
alter table public.logs enable row level security;
revoke all on public.logs from anon, authenticated;

grant select, insert, delete, update (started_at, ended_at, details, note) on public.logs to authenticated;
create policy "members read logs"   on public.logs for select to authenticated using (public.is_family_member(family_id));
create policy "members add logs"    on public.logs for insert to authenticated with check (public.is_family_member(family_id) and logged_by = (select auth.uid()));
create policy "members edit logs"   on public.logs for update to authenticated using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));
create policy "members delete logs" on public.logs for delete to authenticated using (public.is_family_member(family_id));
