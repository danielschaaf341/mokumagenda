-- Pilskaart – "Aanpassen / Weghalen" (Dec 2026). Paste once into Supabase → SQL Editor → Run (after schema.sql).
-- Safe to run again. Also appended to schema.sql.
--
-- Visitors still cannot update or delete rows. Instead every new report/note carries a random `edit_key` that only
-- the visitor's own browser knows (kept in localStorage). pils_retract(key) hides that row within 24 hours, so a
-- typo can be taken back and sent again. Retracted rows stay in the table (hidden + retracted) for the owner.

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
