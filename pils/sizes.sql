-- Pilskaart – maten: vaasje (25 cl), pint (50 cl) en elke andere maat (Dec 2026). Fluitje is vervallen.
-- Paste once into Supabase → SQL Editor → Run (after schema.sql and edit.sql). Safe to run again.
-- Also appended to schema.sql.
--
-- `size` is 'vaasje', 'pint' or 'cl<n>' for any other glass of 10–100 cl ('cl40' = 0,4 l).
-- 25 and 50 cl are always 'vaasje' and 'pint', so one glass never ends up under two names.

alter table public.reports drop constraint if exists reports_size_check;
update public.reports set size = 'cl20' where size = 'fluitje';
alter table public.reports add constraint reports_size_check
  check (size in ('vaasje', 'pint') or (size ~ '^cl([1-9][0-9]|100)$' and size not in ('cl25', 'cl50')));

-- the app asks this once: only when it exists are Pint and "Andere maat" shown
create or replace function public.pils_sizes() returns boolean language sql immutable as $$ select true $$;
revoke all on function public.pils_sizes() from public;
grant execute on function public.pils_sizes() to anon, authenticated;
