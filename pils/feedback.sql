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
