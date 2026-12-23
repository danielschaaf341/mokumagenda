-- Pilskaart – Supabase schema. Paste this whole file once into Supabase → SQL Editor → Run.
-- Safe to run again (drops and recreates the views, functions and policies; tables are kept).
--
-- Model: anyone with the site link may ADD a price report or a missing café (no account).
-- Nobody can change or delete via the API; the owner moderates afterwards in Table Editor by
-- setting `hidden = true` on a row. Rate limits per IP (hashed, never shown) live in a trigger.

create table if not exists public.places (
  id          text primary key check (id ~ '^u-[0-9a-f-]{36}$'),
  name        text not null check (char_length(btrim(name)) between 2 and 60),
  lat         double precision not null check (lat between 52.27 and 52.44),
  lng         double precision not null check (lng between 4.72 and 5.08),
  created_at  timestamptz not null default now(),
  hidden      boolean not null default false,
  ip_hash     text
);

create table if not exists public.reports (
  id          bigint generated always as identity primary key,
  place_id    text not null check (place_id ~ '^(osm-[nwr][0-9]{1,12}|u-[0-9a-f-]{36})$'),
  size        text not null check (size in ('vaasje', 'pint') or (size ~ '^cl([1-9][0-9]|100)$' and size not in ('cl25', 'cl50'))),   -- 'cl40' = 0,4 l
  price       numeric(4,2) not null check (price between 1 and 15),
  happy_hour  boolean not null default false,
  brand       text check (brand is null or char_length(btrim(brand)) between 1 and 30),
  confirm     boolean not null default false,          -- "klopt nog": same price confirmed
  created_at  timestamptz not null default now(),
  hidden      boolean not null default false,
  ip_hash     text
);
create index if not exists reports_place_idx on public.reports (place_id, size, created_at desc);
create index if not exists reports_ip_idx on public.reports (ip_hash, created_at desc);
create index if not exists places_ip_idx on public.places (ip_hash, created_at desc);

-- who is calling (hashed): Supabase passes the client IP in the request headers
create or replace function public.pils_ip_hash() returns text
language sql stable as $$
  select md5('pils:' || coalesce(
    nullif(current_setting('request.headers', true), '')::json ->> 'cf-connecting-ip',
    split_part(nullif(current_setting('request.headers', true), '')::json ->> 'x-forwarded-for', ',', 1),
    'unknown'))
$$;

-- server-side defaults + limits; clients cannot set hidden/created_at/ip_hash themselves
create or replace function public.pils_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  new.ip_hash    := public.pils_ip_hash();
  new.created_at := now();
  new.hidden     := false;
  if tg_table_name = 'reports' then
    new.brand := nullif(btrim(new.brand), '');
    select count(*) into n from public.reports where ip_hash = new.ip_hash and created_at > now() - interval '1 hour';
    if n >= 20 then raise exception 'rate_limit' using errcode = 'P0001'; end if;
    select count(*) into n from public.reports
      where ip_hash = new.ip_hash and place_id = new.place_id and size = new.size and created_at > now() - interval '10 minutes';
    if n >= 1 then raise exception 'duplicate' using errcode = 'P0001'; end if;
  else
    new.name := btrim(new.name);
    select count(*) into n from public.places where ip_hash = new.ip_hash and created_at > now() - interval '1 hour';
    if n >= 5 then raise exception 'rate_limit' using errcode = 'P0001'; end if;
  end if;
  return new;
end $$;

drop trigger if exists reports_before_insert on public.reports;
create trigger reports_before_insert before insert on public.reports
  for each row execute function public.pils_before_insert();
drop trigger if exists places_before_insert on public.places;
create trigger places_before_insert before insert on public.places
  for each row execute function public.pils_before_insert();

-- row level security: anonymous visitors may only INSERT; reading goes through the views below
alter table public.reports enable row level security;
alter table public.places  enable row level security;
drop policy if exists "anyone can add a report" on public.reports;
create policy "anyone can add a report" on public.reports for insert to anon, authenticated with check (true);
drop policy if exists "anyone can add a place" on public.places;
create policy "anyone can add a place" on public.places for insert to anon, authenticated with check (true);

revoke all on public.reports, public.places from anon, authenticated;
grant insert (place_id, size, price, happy_hour, brand, confirm) on public.reports to anon, authenticated;
grant insert (id, name, lat, lng) on public.places to anon, authenticated;

-- read side (views run as their owner, so they see the tables but expose no ip_hash and no hidden rows)
drop view if exists public.pils_prices;
drop view if exists public.pils_recent;
drop view if exists public.pils_places;

-- per café, size and happy-hour flag: median of the last 10 visible reports from the past 18 months
create view public.pils_prices as
with r as (
  select place_id, size, happy_hour, price, created_at,
         row_number() over (partition by place_id, size, happy_hour order by created_at desc) as rn
  from public.reports
  where not hidden and created_at > now() - interval '18 months'
)
select place_id, size, happy_hour,
       percentile_disc(0.5) within group (order by price) as price,   -- a price someone actually reported
       count(*)::int as n,
       max(created_at) as last_at
from r where rn <= 10
group by place_id, size, happy_hour;

create view public.pils_recent as
  select place_id, size, price, happy_hour, brand, confirm, created_at
  from public.reports where not hidden;

create view public.pils_places as
  select id, name, lat, lng from public.places where not hidden;

grant select on public.pils_prices, public.pils_recent, public.pils_places to anon, authenticated;

-- ------------------------------------------------------------ notes (also in notes.sql)
create table if not exists public.notes (
  id          bigint generated always as identity primary key,
  place_id    text not null check (place_id ~ '^(osm-[nwr][0-9]{1,12}|u-[0-9a-f-]{36})$'),
  body        text not null check (char_length(btrim(body)) between 2 and 140),
  name        text check (name is null or char_length(btrim(name)) between 1 and 30),
  created_at  timestamptz not null default now(),
  hidden      boolean not null default false,
  ip_hash     text
);
create index if not exists notes_place_idx on public.notes (place_id, created_at desc);
create index if not exists notes_ip_idx on public.notes (ip_hash, created_at desc);

-- limits: 10 notes per hour per network, one per café per 10 minutes; links are refused
create or replace function public.pils_note_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  new.ip_hash    := public.pils_ip_hash();
  new.created_at := now();
  new.hidden     := false;
  new.body       := btrim(regexp_replace(new.body, '\s+', ' ', 'g'));
  new.name       := nullif(btrim(new.name), '');
  if new.body ~* '(https?://|www\.|\.(com|nl|net|org|io)\b)' then raise exception 'link' using errcode = 'P0001'; end if;
  select count(*) into n from public.notes where ip_hash = new.ip_hash and created_at > now() - interval '1 hour';
  if n >= 10 then raise exception 'rate_limit' using errcode = 'P0001'; end if;
  select count(*) into n from public.notes
    where ip_hash = new.ip_hash and place_id = new.place_id and created_at > now() - interval '10 minutes';
  if n >= 1 then raise exception 'duplicate' using errcode = 'P0001'; end if;
  return new;
end $$;
drop trigger if exists notes_before_insert on public.notes;
create trigger notes_before_insert before insert on public.notes
  for each row execute function public.pils_note_before_insert();

alter table public.notes enable row level security;
drop policy if exists "anyone can add a note" on public.notes;
create policy "anyone can add a note" on public.notes for insert to anon, authenticated with check (true);
revoke all on public.notes from anon, authenticated;
grant insert (place_id, body, name) on public.notes to anon, authenticated;

drop view if exists public.pils_notes;
create view public.pils_notes as
  select place_id, body, name, created_at from public.notes where not hidden;
grant select on public.pils_notes to anon, authenticated;

-- ------------------------------------------------------------ aanpassen / weghalen (also in edit.sql)
alter table public.reports add column if not exists edit_key text;
alter table public.reports add column if not exists retracted boolean not null default false;
alter table public.notes   add column if not exists edit_key text;
alter table public.notes   add column if not exists retracted boolean not null default false;
create index if not exists reports_edit_idx on public.reports (edit_key) where edit_key is not null;
create index if not exists notes_edit_idx   on public.notes (edit_key)   where edit_key is not null;

-- same limits as before; a retracted report/note no longer counts for the "once per 10 minutes" rule
create or replace function public.pils_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  new.ip_hash    := public.pils_ip_hash();
  new.created_at := now();
  new.hidden     := false;
  if tg_table_name = 'reports' then
    new.retracted := false;
    if new.edit_key is not null and new.edit_key !~ '^[0-9a-f-]{32,40}$' then new.edit_key := null; end if;
    new.brand := nullif(btrim(new.brand), '');
    select count(*) into n from public.reports where ip_hash = new.ip_hash and created_at > now() - interval '1 hour';
    if n >= 20 then raise exception 'rate_limit' using errcode = 'P0001'; end if;
    select count(*) into n from public.reports
      where ip_hash = new.ip_hash and place_id = new.place_id and size = new.size and not retracted
        and created_at > now() - interval '10 minutes';
    if n >= 1 then raise exception 'duplicate' using errcode = 'P0001'; end if;
  else
    new.name := btrim(new.name);
    select count(*) into n from public.places where ip_hash = new.ip_hash and created_at > now() - interval '1 hour';
    if n >= 5 then raise exception 'rate_limit' using errcode = 'P0001'; end if;
  end if;
  return new;
end $$;

create or replace function public.pils_note_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  new.ip_hash    := public.pils_ip_hash();
  new.created_at := now();
  new.hidden     := false;
  new.retracted  := false;
  if new.edit_key is not null and new.edit_key !~ '^[0-9a-f-]{32,40}$' then new.edit_key := null; end if;
  new.body       := btrim(regexp_replace(new.body, '\s+', ' ', 'g'));
  new.name       := nullif(btrim(new.name), '');
  if new.body ~* '(https?://|www\.|\.(com|nl|net|org|io)\b)' then raise exception 'link' using errcode = 'P0001'; end if;
  select count(*) into n from public.notes where ip_hash = new.ip_hash and created_at > now() - interval '1 hour';
  if n >= 10 then raise exception 'rate_limit' using errcode = 'P0001'; end if;
  select count(*) into n from public.notes
    where ip_hash = new.ip_hash and place_id = new.place_id and not retracted and created_at > now() - interval '10 minutes';
  if n >= 1 then raise exception 'duplicate' using errcode = 'P0001'; end if;
  return new;
end $$;

grant insert (place_id, size, price, happy_hour, brand, confirm, edit_key) on public.reports to anon, authenticated;
grant insert (place_id, body, name, edit_key) on public.notes to anon, authenticated;

-- take back your own report or note (only with its key, only within 24 hours)
create or replace function public.pils_retract(key text) returns boolean
language plpgsql security definer set search_path = public as $$
declare n int := 0; m int := 0;
begin
  if key is null or key !~ '^[0-9a-f-]{32,40}$' then return false; end if;
  update public.reports set hidden = true, retracted = true
    where edit_key = key and not retracted and created_at > now() - interval '24 hours';
  get diagnostics n = row_count;
  update public.notes set hidden = true, retracted = true
    where edit_key = key and not retracted and created_at > now() - interval '24 hours';
  get diagnostics m = row_count;
  return n + m > 0;
end $$;
revoke all on function public.pils_retract(text) from public;
grant execute on function public.pils_retract(text) to anon, authenticated;

-- ------------------------------------------------------------ maten: vaasje, pint, andere (also in sizes.sql)
alter table public.reports drop constraint if exists reports_size_check;
update public.reports set size = 'cl20' where size = 'fluitje';
alter table public.reports add constraint reports_size_check
  check (size in ('vaasje', 'pint') or (size ~ '^cl([1-9][0-9]|100)$' and size not in ('cl25', 'cl50')));

-- the app asks this once: only when it exists are Pint and "Andere maat" shown
create or replace function public.pils_sizes() returns boolean language sql immutable as $$ select true $$;
revoke all on function public.pils_sizes() from public;
grant execute on function public.pils_sizes() to anon, authenticated;

-- Mokumagenda – feedback from the "Feedback" tab (Dec 2026).
-- Paste this once into Supabase → SQL Editor → Run (it is also part of schema.sql). Safe to run again.
-- kind 'prijs' = the flag next to a beer price (café · price · place_id in `body`): fix it via Table Editor → reports → hidden = true.
-- Anyone may SEND feedback; nobody can read, change or delete it through the site.
-- Reading: Supabase → Table Editor → feedback (newest: sort on created_at). Tick `done` when handled.

create table if not exists public.feedback (
  id          bigint generated always as identity primary key,
  kind        text not null check (kind in ('plek', 'functie', 'algemeen', 'prijs')),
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

-- mail for every new message, via Resend (free plan). Does nothing until both secrets exist; a mail problem never blocks a message.
-- Setup (values only ever in Supabase Vault, never in this repo), run once in the SQL Editor:
--   select vault.create_secret('<Resend API key>', 'resend_key');
--   select vault.create_secret('<your e-mail = the address of the Resend account>', 'feedback_mail');
create extension if not exists pg_net with schema extensions;
create or replace function public.feedback_mail() returns trigger
language plpgsql security definer set search_path = '' as $$
declare api_key text; mail_to text;
begin
  select decrypted_secret into api_key from vault.decrypted_secrets where name = 'resend_key';
  select decrypted_secret into mail_to from vault.decrypted_secrets where name = 'feedback_mail';
  if api_key is null or mail_to is null then return null; end if;
  perform net.http_post(
    url     := 'https://api.resend.com/emails',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || api_key),
    body    := jsonb_build_object(
      'from', 'Mokumagenda <onboarding@resend.dev>',
      'to', jsonb_build_array(mail_to),
      'subject', case new.kind when 'plek' then 'Mist een event of plek' when 'functie' then 'Mist een functie'
                               when 'prijs' then 'Bierprijs klopt niet' else 'Algemene feedback' end,
      'text', new.body || coalesce(E'\n\nLink: ' || new.link, '')));
  return null;
exception when others then
  return null;
end $$;
revoke all on function public.feedback_mail() from public, anon, authenticated;
drop trigger if exists feedback_mail on public.feedback;
create trigger feedback_mail after insert on public.feedback
  for each row execute function public.feedback_mail();
