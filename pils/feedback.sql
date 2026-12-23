-- Mokumagenda – feedback from the "Feedback" tab (Dec 2026).
-- Paste this once into Supabase → SQL Editor → Run (it is also part of schema.sql). Safe to run again.
-- Anyone may SEND feedback; nobody can read, change or delete it through the site.
-- Reading: Supabase → Table Editor → feedback (newest: sort on created_at). Tick `done` when handled.

create table if not exists public.feedback (
  id          bigint generated always as identity primary key,
  kind        text not null check (kind in ('plek', 'functie', 'algemeen')),
  body        text not null check (char_length(btrim(body)) between 2 and 1000),
  link        text check (link is null or char_length(link) between 4 and 300),
  created_at  timestamptz not null default now(),
  done        boolean not null default false,
  ip_hash     text
);
create index if not exists feedback_ip_idx on public.feedback (ip_hash, created_at desc);

-- limits: 5 messages per hour per network, 200 per day in total
create or replace function public.feedback_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  new.ip_hash    := public.pils_ip_hash();
  new.created_at := now();
  new.done       := false;
  new.body       := btrim(new.body);
  new.link       := nullif(btrim(new.link), '');
  select count(*) into n from public.feedback where ip_hash = new.ip_hash and created_at > now() - interval '1 hour';
  if n >= 5 then raise exception 'rate_limit' using errcode = 'P0001'; end if;
  select count(*) into n from public.feedback where created_at > now() - interval '1 day';
  if n >= 200 then raise exception 'rate_limit' using errcode = 'P0001'; end if;
  return new;
end $$;
drop trigger if exists feedback_before_insert on public.feedback;
create trigger feedback_before_insert before insert on public.feedback
  for each row execute function public.feedback_before_insert();

alter table public.feedback enable row level security;
drop policy if exists "anyone can send feedback" on public.feedback;
create policy "anyone can send feedback" on public.feedback for insert to anon, authenticated with check (true);
revoke all on public.feedback from anon, authenticated;
grant insert (kind, body, link) on public.feedback to anon, authenticated;
