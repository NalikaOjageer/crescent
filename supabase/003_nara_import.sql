-- =====================================================================
-- Crescent: one-time import from Nara.
-- Run this ONCE in Supabase → SQL Editor → New query → Run, after
-- 002_logs.sql. Test project first, then the real one.
--
-- The app reads Nara's CSV export on the phone, converts it, and sends it
-- here in batches. These functions check everything again on the server,
-- so the import can only ever add to YOUR family, only once, and never
-- creates duplicates (each Nara entry has its own id).
-- =====================================================================

-- When this family finished its Nara import. Empty = not imported yet.
alter table public.families add column nara_imported_at timestamptz;

-- Let imported Baby Firsts remember their Nara id too, so they can't be
-- imported twice.
alter table public.milestones
  add column source     text,
  add column source_key text,
  add constraint milestones_family_source_key unique (family_id, source_key);

-- ---------------------------------------------------------------------
-- import_nara: add one batch (at most 2000 entries) for the caller's family.
--   p_logs:   [{kind, started_at, ended_at, details, note, logged_by, source_key}]
--   p_firsts: [{title, achieved_on, note, logged_by, source_key}]
-- Returns how many new rows were added (repeats are skipped).
-- ---------------------------------------------------------------------
create function public.import_nara(p_logs jsonb, p_firsts jsonb)
returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_family uuid;
  v_child uuid;
  n_logs int := 0;
  n_firsts int := 0;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  select family_id into v_family from public.family_members where user_id = v_uid;
  if v_family is null then raise exception 'You are not in a family yet'; end if;
  if (select nara_imported_at from public.families where id = v_family) is not null then
    raise exception 'Nara data has already been imported';
  end if;
  if jsonb_array_length(coalesce(p_logs, '[]')) + jsonb_array_length(coalesce(p_firsts, '[]')) > 2000 then
    raise exception 'Too many entries in one batch';
  end if;

  select id into v_child from public.children where family_id = v_family order by created_at limit 1;
  if v_child is null then raise exception 'No child in this family'; end if;

  -- "Logged by" must be a member of this family; otherwise it's you.
  insert into public.logs (family_id, child_id, kind, started_at, ended_at, details, note, logged_by, source, source_key)
  select v_family, v_child, r.kind, r.started_at, r.ended_at, coalesce(r.details, '{}'),
         nullif(left(r.note, 2000), ''),
         case when exists (select 1 from public.family_members m where m.family_id = v_family and m.user_id = r.logged_by)
              then r.logged_by else v_uid end,
         'nara', r.source_key
  from jsonb_to_recordset(coalesce(p_logs, '[]'))
       as r(kind text, started_at timestamptz, ended_at timestamptz, details jsonb, note text, logged_by uuid, source_key text)
  where r.source_key is not null
  on conflict (family_id, source_key) do nothing;
  get diagnostics n_logs = row_count;

  insert into public.milestones (family_id, child_id, title, achieved_on, note, logged_by, source, source_key)
  select v_family, v_child, left(trim(r.title), 120), r.achieved_on,
         nullif(left(r.note, 2000), ''),
         case when exists (select 1 from public.family_members m where m.family_id = v_family and m.user_id = r.logged_by)
              then r.logged_by else v_uid end,
         'nara', r.source_key
  from jsonb_to_recordset(coalesce(p_firsts, '[]'))
       as r(title text, achieved_on date, note text, logged_by uuid, source_key text)
  where r.source_key is not null and trim(coalesce(r.title, '')) <> ''
  on conflict (family_id, source_key) do nothing;
  get diagnostics n_firsts = row_count;

  return n_logs + n_firsts;
end $$;

-- finish_nara_import: mark the import as done. After this, import_nara
-- refuses this family and the app hides the import screen for both of you.
create function public.finish_nara_import()
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_family uuid;
begin
  select family_id into v_family from public.family_members where user_id = auth.uid();
  if v_family is null then raise exception 'You are not in a family yet'; end if;
  update public.families set nara_imported_at = now() where id = v_family and nara_imported_at is null;
end $$;

revoke execute on function public.import_nara(jsonb, jsonb)  from public, anon;
revoke execute on function public.finish_nara_import()        from public, anon;
grant  execute on function public.import_nara(jsonb, jsonb)  to authenticated;
grant  execute on function public.finish_nara_import()        to authenticated;
