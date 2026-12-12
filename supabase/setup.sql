-- BriefReady database setup.
-- Run this once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
-- It is safe to run again: every step checks what already exists.

-- One row per brief. Each brief belongs to the signed-in user who created it.
create table if not exists public.briefs (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 80),
  title text not null default '' check (char_length(title) <= 200),
  request_text text not null check (char_length(request_text) <= 12000),
  result jsonb,
  reply_history jsonb not null default '[]'::jsonb,
  versions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists briefs_user_updated on public.briefs (user_id, updated_at desc);

-- Row-level security: a user can only ever see or change their own briefs.
alter table public.briefs enable row level security;

drop policy if exists "Users read their own briefs" on public.briefs;
create policy "Users read their own briefs" on public.briefs
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Users add their own briefs" on public.briefs;
create policy "Users add their own briefs" on public.briefs
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "Users change their own briefs" on public.briefs;
create policy "Users change their own briefs" on public.briefs
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "Users delete their own briefs" on public.briefs;
create policy "Users delete their own briefs" on public.briefs
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Only signed-in users may use the table at all; visitors who are not signed in get nothing.
revoke all on public.briefs from anon;
grant select, insert, update, delete on public.briefs to authenticated;
