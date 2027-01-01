-- Additive web intake queue. This does not create or modify jobs, customers, invoices or payments.
create table public.website_service_requests (
  id uuid primary key,
  payload jsonb not null check (
    jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 8192
    and coalesce(payload->>'kind','') in ('delivery','swap','pickup')
    and length(coalesce(payload->>'name','')) between 1 and 120
    and coalesce(payload->>'phone','') ~ '^\+1[0-9]{10}$'
    and length(coalesce(payload->>'address','')) between 1 and 250
    and coalesce(payload->>'city','') in ('Las Vegas','North Las Vegas','Henderson')
    and coalesce(payload->>'date','') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    and ((payload->>'kind' = 'delivery' and coalesce(payload->>'size','') in ('20 Yard','40 Yard'))
      or (payload->>'kind' in ('swap','pickup') and length(coalesce(payload->>'jobReference','')) between 1 and 80))
  ),
  status text not null default 'pending' check(status in ('pending','contacted','closed','declined')),
  revision integer not null default 0 check(revision >= 0),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by_id text,
  linked_job_id text unique,
  linked_job_reference text,
  check ((status='closed') = (linked_job_id is not null and linked_job_reference is not null))
);
create index website_requests_queue_idx on public.website_service_requests(status, created_at desc);
create index website_requests_contact_idx on public.website_service_requests((payload->>'phone'), created_at desc);
alter table public.website_service_requests enable row level security;
revoke all on public.website_service_requests from public, anon, authenticated;
grant select, update(status, linked_job_id) on public.website_service_requests to authenticated;
grant select, insert on public.website_service_requests to service_role;
create policy website_requests_dispatch_read on public.website_service_requests for select to authenticated
  using (auth.uid() is not null and public.has_permission('jobs') is true and public.has_permission('dumpsters') is true);
create policy website_requests_dispatch_update on public.website_service_requests for update to authenticated
  using (auth.uid() is not null and public.has_permission('jobs') is true and public.has_permission('dumpsters') is true)
  with check (auth.uid() is not null and public.has_permission('jobs') is true and public.has_permission('dumpsters') is true);
create function public.stamp_website_request_review() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if not ((old.status='pending' and new.status in ('contacted','closed','declined'))
    or (old.status='contacted' and new.status in ('closed','declined'))) then
    raise exception using errcode='23514', message='Invalid request transition';
  end if;
  -- Dispatch chooses an actual normal job after verifying contact and address.
  -- This changes only the intake record, never a job, invoice or payment.
  if new.status='closed' then
    select j.reference into new.linked_job_reference from public.jobs j
      where j.id=new.linked_job_id and j.deleted_at is null and j.archived_at is null
      and j.status::text not in ('cancelled','canceled')
      and j.service_type::text=case new.payload->>'kind' when 'delivery' then 'Delivery' when 'swap' then 'Swap / Exchange' when 'pickup' then 'Pick-Up' end
      and (new.payload->>'kind'<>'delivery' or j.dumpster_size::text=new.payload->>'size')
      and (new.payload->>'kind'<>'swap' or j.swap_root_job_id is not null);
    if not found then raise exception using errcode='23514',message='Select a matching existing dispatch job'; end if;
  elsif new.linked_job_id is not null then
    raise exception using errcode='23514',message='Only scheduled requests may be linked';
  end if;
  new.revision := old.revision + 1;
  new.reviewed_at := clock_timestamp();
  new.reviewed_by_id := public.current_app_user_id();
  return new;
end;
$$;
revoke all on function public.stamp_website_request_review() from public, anon, authenticated;
create trigger website_request_review before update on public.website_service_requests
  for each row execute function public.stamp_website_request_review();

-- Explicit server-read privilege and a constrained column grant for the singleton row lock.
grant select on public.website_availability_settings to service_role;
grant update(id) on public.website_availability_settings to service_role;
-- Availability requires only these existing operational columns, not write access.
grant select(assigned_dumpster_id, dumpster_size, service_type, deleted_at, archived_at, status, scheduled_for) on public.jobs to service_role;
grant select(id, size, deleted_at, status) on public.dumpsters to service_role;
grant select(dumpster_id, retrieved_at) on public.container_placements to service_role;

-- Only the Overwatch server may ask for these sanitized availability booleans.
-- Reserve excludes all outstanding delivery/swap jobs and open placement IDs;
-- outstanding web requests are also held conservatively until closed or declined.
create function public.website_public_availability(request_day date) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with policy as (
    select s.*, (now() at time zone 'America/Los_Angeles')::date today
    from public.website_availability_settings s where s.id
  ), pending_jobs as (
    select assigned_dumpster_id, dumpster_size, service_type from public.jobs
    where deleted_at is null and archived_at is null and status in ('pending','en_route','arrived')
  ), yard as (
    select d.id, d.size::text size from public.dumpsters d
    where d.deleted_at is null and d.status::text='in_yard' and not exists (
      select 1 from public.container_placements p where p.dumpster_id=d.id and p.retrieved_at is null
    )
  ), counts as (
    select sizes.size,
      (select count(*) from yard y where y.size=sizes.size and not exists (
        select 1 from pending_jobs j where j.assigned_dumpster_id=y.id
      )) -
      ((select count(*) from pending_jobs j where j.dumpster_size::text=sizes.size and j.service_type::text in ('Delivery','Swap / Exchange'))
      - (select count(distinct j.assigned_dumpster_id) from pending_jobs j join yard y on y.id=j.assigned_dumpster_id
          where j.dumpster_size::text=sizes.size and y.size=sizes.size and j.service_type::text in ('Delivery','Swap / Exchange')))
      - (select count(*) from public.website_service_requests r where r.status in ('pending','contacted')
          and r.payload->>'kind'='delivery' and r.payload->>'size'=sizes.size) remaining
    from (values ('20 Yard'),('40 Yard')) sizes(size)
  ), capacity as (
    select p.*, (select count(*) from public.jobs j where j.deleted_at is null and j.archived_at is null
      and j.status<>'cancelled' and (j.scheduled_for at time zone 'America/Los_Angeles')::date=request_day)
      + (select count(*) from public.website_service_requests r where r.status in ('pending','contacted')
         and r.payload->>'date'=request_day::text) stops
    from policy p
  ), result as (
    select c.*, (request_day between c.today+c.lead_days and c.today+365
      and not request_day=any(c.blocked_dates) and c.stops<c.daily_capacity and not c.requests_paused) can_deliver
    from capacity c
  )
  select coalesce((select jsonb_build_object(
      'delivery20',coalesce(r.can_deliver and r.allow_20 and (select remaining from counts where size='20 Yard')>r.reserve_20,false),
      'delivery40',coalesce(r.can_deliver and r.allow_40 and (select remaining from counts where size='40 Yard')>r.reserve_40,false),
      'serviceRequests',coalesce(not r.requests_paused and request_day between r.today and r.today+365,false)
    ) from result r), '{"delivery20":false,"delivery40":false,"serviceRequests":false}'::jsonb);
$$;
revoke all on function public.website_public_availability(date) from public, anon, authenticated;
grant execute on function public.website_public_availability(date) to service_role;

create function public.website_submit_request(request_id uuid, request_payload jsonb) returns text
language plpgsql security invoker set search_path = '' as $$
declare existing jsonb; availability jsonb; requested_day date; kind text;
begin
  -- Serialize only web intake and the singleton dispatch policy. No existing
  -- dispatch job or inventory row is locked or changed.
  perform 1 from public.website_availability_settings where id for update;
  if not found then return 'unavailable'; end if;
  select payload into existing from public.website_service_requests where id=request_id;
  if found then return case when existing=request_payload then 'accepted' else 'conflict' end; end if;
  if request_id is null or jsonb_typeof(request_payload)<>'object' or octet_length(request_payload::text)>8192
    then return 'invalid'; end if;
  requested_day := (request_payload->>'date')::date;
  kind := request_payload->>'kind';
  availability := public.website_public_availability(requested_day);
  if kind='delivery' and not coalesce((availability->>(case when request_payload->>'size'='20 Yard'
    then 'delivery20' when request_payload->>'size'='40 Yard' then 'delivery40' else 'invalid' end))::boolean,false)
    then return 'unavailable'; end if;
  if kind in ('swap','pickup') and not coalesce((availability->>'serviceRequests')::boolean,false)
    then return 'unavailable'; end if;
  if kind is null or kind not in ('delivery','swap','pickup') then return 'invalid'; end if;
  if (select count(*) from public.website_service_requests where created_at>now()-interval '1 minute')>=20
    or (select count(*) from public.website_service_requests where payload->>'phone'=request_payload->>'phone'
        and created_at>now()-interval '1 hour')>=3 then return 'rate_limited'; end if;
  insert into public.website_service_requests(id,payload) values(request_id,request_payload);
  return 'accepted';
exception when check_violation or invalid_datetime_format or datetime_field_overflow or not_null_violation then
  return 'invalid';
end;
$$;
revoke all on function public.website_submit_request(uuid,jsonb) from public, anon, authenticated;
grant execute on function public.website_submit_request(uuid,jsonb) to service_role;
