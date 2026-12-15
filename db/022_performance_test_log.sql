-- 022: change history for performance_tests (Testing day, v6.4.11).
--
-- Who changed which jump or sprint result, what it was before, and when, so a bad edit can be
-- undone. Written by a trigger on performance_tests, so every screen (Testing day on the rack
-- iPad, the coach Results view, a Profile card, a Plyomat import) is covered and no screen can
-- skip it. Nothing existing is changed or deleted by this file: it adds one table, one trigger and
-- one function.
--
-- "Who": every coach and device shares one sign-in, so the login can't say. The app sends the coach's
-- name and the device's name as two request headers (x-hpd-coach, x-hpd-device) on writes to
-- performance_tests; the trigger reads them from request.headers. Missing headers just give a blank
-- name. It is a record, not a security feature: anyone signed in could type another name.
--
-- Undo: restore_performance_test_change(log_id) puts the "before" values back (an edit) or the whole
-- row back (a delete). It refuses if a newer change to the same result exists, so an old undo can't
-- wipe out a newer edit. The restore is itself logged by the trigger.
--
-- Apply AFTER the owner says yes (AGENTS.md section 0.4). The app works without it: the history just
-- stays empty and Undo says it isn't available.

create table if not exists public.performance_test_log (
  id         bigint generated always as identity primary key,
  test_id    uuid        not null,
  action     text        not null check (action in ('add', 'edit', 'delete')),
  before     jsonb,                       -- the row before an edit or delete
  after      jsonb,                       -- the row after an add or edit
  changed_at timestamptz not null default now(),
  changed_by uuid        default auth.uid(),
  coach_name text,
  device     text
);
create index if not exists performance_test_log_test_idx on public.performance_test_log (test_id, changed_at desc);
create index if not exists performance_test_log_changed_idx on public.performance_test_log (changed_at desc);

alter table public.performance_test_log enable row level security;
drop policy if exists approved_coaches_read on public.performance_test_log;
create policy approved_coaches_read on public.performance_test_log
  for select to authenticated using (public.is_approved_coach());
-- No insert, update or delete policy: only the trigger and the restore function write here.
revoke all on public.performance_test_log from anon, authenticated;
grant select on public.performance_test_log to authenticated;

create or replace function public.log_performance_test_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  h     json;
  coach text;
  dev   text;
begin
  begin
    h := nullif(current_setting('request.headers', true), '')::json;
  exception when others then
    h := null;
  end;
  coach := nullif(left(coalesce(h ->> 'x-hpd-coach', ''), 40), '');
  dev   := nullif(left(coalesce(h ->> 'x-hpd-device', ''), 40), '');

  if tg_op = 'INSERT' then
    -- Typed results only: a Plyomat import adds hundreds of rows and is its own record.
    if new.source = 'manual' then
      insert into public.performance_test_log (test_id, action, after, coach_name, device)
      values (new.id, 'add', to_jsonb(new), coach, dev);
    end if;
    return new;
  elsif tg_op = 'UPDATE' then
    if to_jsonb(old) is distinct from to_jsonb(new) then
      insert into public.performance_test_log (test_id, action, before, after, coach_name, device)
      values (new.id, 'edit', to_jsonb(old), to_jsonb(new), coach, dev);
    end if;
    return new;
  else
    insert into public.performance_test_log (test_id, action, before, coach_name, device)
    values (old.id, 'delete', to_jsonb(old), coach, dev);
    return old;
  end if;
end;
$$;

drop trigger if exists performance_tests_log on public.performance_tests;
create trigger performance_tests_log
  after insert or update or delete on public.performance_tests
  for each row execute function public.log_performance_test_change();

create or replace function public.restore_performance_test_change(p_log_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  l   public.performance_test_log;
  b   public.performance_tests;
  now_row public.performance_tests;
begin
  if not public.is_approved_coach() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into l from public.performance_test_log where id = p_log_id;
  if found then
    -- One undo per result at a time, so a coach's newer edit can't slip in between the check and the write.
    perform pg_advisory_xact_lock(hashtextextended(l.test_id::text, 0));
  end if;
  if not found then
    raise exception 'That change is no longer on record.' using errcode = 'P0002';
  end if;
  perform 1 from public.performance_tests where id = l.test_id for update; -- wait for an edit in progress
  if exists (select 1 from public.performance_test_log n where n.test_id = l.test_id and n.id > l.id) then
    raise exception 'A newer change to this result exists. Undo that one first.' using errcode = 'P0001';
  end if;
  select * into now_row from public.performance_tests where id = l.test_id for update;

  if l.action = 'add' then
    -- Undo an add: take the result away again (the delete is logged too).
    delete from public.performance_tests where id = l.test_id;
    return null;
  end if;

  b := jsonb_populate_record(null::public.performance_tests, l.before);
  if l.action = 'edit' then
    if now_row.id is null then
      insert into public.performance_tests select (b).*;
    else
      update public.performance_tests set
        athlete_id = b.athlete_id, athlete_name = b.athlete_name, sport = b.sport,
        test_type = b.test_type, test_variant = b.test_variant, metric = b.metric, unit = b.unit,
        source = b.source, notes = b.notes, created_at = b.created_at
      where id = l.test_id;
    end if;
  else -- delete
    if now_row.id is not null then
      raise exception 'That result is already back.' using errcode = 'P0001';
    end if;
    insert into public.performance_tests select (b).*;
  end if;
  return (select to_jsonb(t) from public.performance_tests t where t.id = l.test_id);
end;
$$;

revoke all on function public.restore_performance_test_change(bigint) from public, anon;
grant execute on function public.restore_performance_test_change(bigint) to authenticated;
revoke all on function public.log_performance_test_change() from public, anon, authenticated;

-- To undo this file (nothing else depends on it):
--   drop trigger if exists performance_tests_log on public.performance_tests;
--   drop function if exists public.restore_performance_test_change(bigint);
--   drop function if exists public.log_performance_test_change();
--   drop table if exists public.performance_test_log;
