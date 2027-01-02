begin;

alter table public.users add column business_development boolean not null default false;

create table dispatch_internal.roll_call_clock_links (
  roll_call_user_id uuid primary key,
  overwatch_user_id text not null unique references public.users(id)
);
alter table dispatch_internal.roll_call_clock_links enable row level security;
revoke all on dispatch_internal.roll_call_clock_links from public, anon, authenticated, service_role;

create function public.roll_call_time_clock(
  roll_call_user uuid, punch public.time_entry_type, expected_entry text
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  employee public.users;
  latest public.time_entries;
  previous_subject text := coalesce(current_setting('request.jwt.claim.sub', true), '');
  today_start timestamptz := date_trunc('day', now() at time zone 'America/Los_Angeles') at time zone 'America/Los_Angeles';
begin
  select u.* into employee
    from dispatch_internal.roll_call_clock_links l
    join public.users u on u.id = l.overwatch_user_id
   where l.roll_call_user_id = roll_call_user
     and u.status = 'active' and u.deleted_at is null
     and u.auth_user_id is not null and u.business_development
     and u.role in ('driver', 'dispatcher', 'office');
  if not found then return null; end if;

  -- The bridge is callable only by the Overwatch server after it has verified
  -- the Roll Call session. Scope the existing permission check and audit actor
  -- to the matched Overwatch account, then restore the caller's context.
  perform set_config('request.jwt.claim.sub', employee.auth_user_id::text, true);
  if not coalesce(public.has_permission('time_clock'), false) then
    perform set_config('request.jwt.claim.sub', previous_subject, true);
    return null;
  end if;

  if punch is not null then
    if punch not in ('clock_in', 'clock_out', 'break_end') then
      raise exception 'Unsupported punch' using errcode = '22023';
    end if;
    -- Share the native clock's per-employee lock. A stale page or a retry
    -- cannot write a second event after either app has changed the clock.
    perform pg_advisory_xact_lock(hashtext(employee.id));
  end if;

  select * into latest from public.time_entries
   where user_id = employee.id and occurred_at >= today_start
   order by occurred_at desc limit 1;
  if punch is not null then
    if latest.id is distinct from expected_entry then
      raise exception 'Clock changed' using errcode = '40001';
    end if;
    latest := public.record_time_event(punch);
  end if;

  perform set_config('request.jwt.claim.sub', previous_subject, true);
  return jsonb_build_object(
    'entryId', latest.id, 'event', latest.entry_type, 'occurredAt', latest.occurred_at
  );
end;
$$;

revoke all on function public.roll_call_time_clock(uuid, public.time_entry_type, text)
  from public, anon, authenticated;
grant execute on function public.roll_call_time_clock(uuid, public.time_entry_type, text)
  to service_role;

commit;
