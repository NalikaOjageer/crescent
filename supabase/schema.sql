-- =====================================================================
-- Crescent: database schema
-- Paste this whole file into Supabase → SQL Editor → "New query" → Run.
-- It's safe to run on a brand-new project. It creates the tables, the
-- security rules (Row-Level Security) and two helper functions.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------

-- A "family" is the private space you and your husband share.
create table public.families (
  id           uuid primary key default gen_random_uuid(),
  name         text not null default 'Our family',
  -- 10-character code the second parent types in to join.
  invite_code  text not null unique
               default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
  created_at   timestamptz not null default now()
);

-- Who belongs to which family (max 2 people, see join_family below).
create table public.family_members (
  family_id    uuid not null references public.families on delete cascade,
  user_id      uuid not null references auth.users on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  created_at   timestamptz not null default now(),
  primary key (family_id, user_id)
);

-- Children in the family (built for one now, but ready for a sibling later).
create table public.children (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null references public.families on delete cascade,
  name        text not null check (char_length(name) between 1 and 40),
  birth_date  date,
  created_at  timestamptz not null default now(),
  unique (id, family_id)
);

-- The milestones themselves.
create table public.milestones (
  id           uuid primary key default gen_random_uuid(),
  family_id    uuid not null references public.families on delete cascade,
  child_id     uuid not null,
  title        text not null check (char_length(title) between 1 and 120),
  achieved_on  date not null,
  note         text check (note is null or char_length(note) <= 2000),
  logged_by    uuid not null default auth.uid() references auth.users,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  -- A milestone can only point at a child from the SAME family.
  foreign key (child_id, family_id) references public.children (id, family_id) on delete cascade
);

create index milestones_child_date_idx on public.milestones (child_id, achieved_on desc);

-- Keep updated_at fresh automatically.
create function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger milestones_touch before update on public.milestones
for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------
-- 2. Security: Row-Level Security (RLS)
--    Every table is locked. Logged-in users can only see and change rows
--    of a family they're a member of. People who aren't logged in see
--    nothing at all.
-- ---------------------------------------------------------------------

create function public.is_family_member(fid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.family_members
    where family_id = fid and user_id = (select auth.uid())
  );
$$;

alter table public.families       enable row level security;
alter table public.family_members enable row level security;
alter table public.children       enable row level security;
alter table public.milestones     enable row level security;

-- Belt and braces: anonymous visitors get no table access at all.
revoke all on public.families, public.family_members, public.children, public.milestones from anon;
revoke all on public.families, public.family_members, public.children, public.milestones from authenticated;

-- families: members can read and rename. They're created via create_family().
grant select, update (name) on public.families to authenticated;
create policy "members read family"   on public.families for select to authenticated using (public.is_family_member(id));
create policy "members rename family" on public.families for update to authenticated using (public.is_family_member(id)) with check (public.is_family_member(id));

-- family_members: see who's in your family; change only your own display name.
grant select, update (display_name) on public.family_members to authenticated;
create policy "members read members" on public.family_members for select to authenticated using (public.is_family_member(family_id));
create policy "edit own name"        on public.family_members for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- children: full access within your family.
grant select, insert, delete, update (name, birth_date) on public.children to authenticated;
create policy "members read children"   on public.children for select to authenticated using (public.is_family_member(family_id));
create policy "members add children"    on public.children for insert to authenticated with check (public.is_family_member(family_id));
create policy "members edit children"   on public.children for update to authenticated using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));
create policy "members delete children" on public.children for delete to authenticated using (public.is_family_member(family_id));

-- milestones: full access within your family. "logged_by" is always you.
grant select, insert, delete, update (title, achieved_on, note) on public.milestones to authenticated;
create policy "members read milestones"   on public.milestones for select to authenticated using (public.is_family_member(family_id));
create policy "members add milestones"    on public.milestones for insert to authenticated with check (public.is_family_member(family_id) and logged_by = (select auth.uid()));
create policy "members edit milestones"   on public.milestones for update to authenticated using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));
create policy "members delete milestones" on public.milestones for delete to authenticated using (public.is_family_member(family_id));

-- ---------------------------------------------------------------------
-- 3. Helper functions the app calls
-- ---------------------------------------------------------------------

-- First parent: creates the family, adds themselves, adds the child.
create function public.create_family(p_display_name text, p_child_name text, p_child_birth_date date)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_family uuid;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  if exists (select 1 from public.family_members where user_id = v_uid) then
    raise exception 'You already belong to a family';
  end if;

  insert into public.families default values returning id into v_family;
  insert into public.family_members (family_id, user_id, display_name) values (v_family, v_uid, trim(p_display_name));
  insert into public.children (family_id, name, birth_date) values (v_family, trim(p_child_name), p_child_birth_date);
  return v_family;
end $$;

-- Second parent: joins with the invite code.
create function public.join_family(p_invite_code text, p_display_name text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_family uuid;
  max_members constant int := 2;   -- raise this if grandparents should join later
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  if exists (select 1 from public.family_members where user_id = v_uid) then
    raise exception 'You already belong to a family';
  end if;

  select id into v_family from public.families where invite_code = upper(trim(p_invite_code));
  if v_family is null then raise exception 'That invite code is not valid'; end if;

  if (select count(*) from public.family_members where family_id = v_family) >= max_members then
    raise exception 'This family is already full';
  end if;

  insert into public.family_members (family_id, user_id, display_name) values (v_family, v_uid, trim(p_display_name));
  return v_family;
end $$;

-- Only logged-in users may call the functions.
revoke execute on function public.create_family(text, text, date) from public, anon;
revoke execute on function public.join_family(text, text)        from public, anon;
revoke execute on function public.is_family_member(uuid)          from public, anon;
grant  execute on function public.create_family(text, text, date) to authenticated;
grant  execute on function public.join_family(text, text)        to authenticated;
grant  execute on function public.is_family_member(uuid)          to authenticated;
