alter table public.jobs
  add column swap_root_job_id text references public.jobs(id),
  add column swap_outgoing_placement_id text references public.container_placements(id),
  add constraint jobs_linked_swap_details check (
    (swap_root_job_id is null and swap_outgoing_placement_id is null) or
    (swap_root_job_id is not null and swap_outgoing_placement_id is not null
      and service_type = 'Swap / Exchange' and assigned_dumpster_id is not null)
  );

create index jobs_swap_root_idx on public.jobs (swap_root_job_id);
create unique index jobs_active_swap_placement_idx
  on public.jobs (swap_outgoing_placement_id)
  where swap_outgoing_placement_id is not null and deleted_at is null
    and status in ('pending', 'en_route', 'arrived');

create schema if not exists dispatch_internal;
revoke all on schema dispatch_internal from public, anon, authenticated;

-- Share the existing booking, audit, and assignment notifications between
-- regular jobs and swaps. Only the two permission-checked RPCs can call this.
create function dispatch_internal.insert_dispatch_job(
  customer_id text, job_address text, job_phone text, service text, container_size text,
  driver_id text, truck_id text, dumpster_id text, schedule_at timestamptz,
  job_notes text, traffic text, customer_name text, rep_id text,
  job_reference text, root_job_id text, outgoing_placement_id text,
  pickup_at timestamptz
) returns public.jobs language plpgsql security definer set search_path = '' as $$
declare actor_id text := public.current_app_user_id(); actor_name text; created public.jobs; resolved text;
begin
  if not coalesce(public.has_permission('jobs'), false) then raise exception 'Jobs permission required'; end if;
  resolved := public.resolve_customer(customer_id, customer_name);
  perform public.assert_active_user(driver_id, 'driver');
  perform public.assert_active_user(rep_id);
  select full_name into actor_name from public.users where id=actor_id;
  insert into public.jobs(customer_id,address,phone,service_type,dumpster_size,assigned_driver_id,assigned_truck_id,assigned_dumpster_id,scheduled_for,notes,traffic_instructions,sales_rep_id,created_by_id,reference,swap_root_job_id,swap_outgoing_placement_id,expected_pickup_at)
  values(resolved,trim(job_address),trim(coalesce(job_phone,'')),service,container_size,driver_id,truck_id,dumpster_id,schedule_at,trim(coalesce(job_notes,'')),nullif(trim(coalesce(traffic,'')),''),rep_id,actor_id,coalesce(job_reference,'#'||nextval('public.job_reference_seq')),root_job_id,outgoing_placement_id,pickup_at)
  returning * into created;
  insert into public.job_events(job_id,event_type,occurred_at) values
    (created.id,'created',now()),(created.id,'assigned',case when driver_id is null then null else now() end),(created.id,'en_route',null),(created.id,'arrived',null),(created.id,'completed',null);
  insert into public.job_activities(job_id,actor_id,actor_name,activity_type,body,dispatch_notified)
    values(created.id,actor_id,actor_name,'created',created.reference||case when driver_id is null then ' created unassigned.' else ' created and assigned.' end,true);
  if driver_id is not null then
    insert into public.notifications(recipient_user_id,source_role,category,title,body,related_job_id)
      values(driver_id,'dispatcher','job_assignment','New job assigned: '||created.reference,service||' at '||job_address||'. Please acknowledge this assignment.',created.id);
  end if;
  perform public.write_audit('jobs',created.id,'create',null,to_jsonb(created),null);
  return created;
end;
$$;

revoke all on function dispatch_internal.insert_dispatch_job(text,text,text,text,text,text,text,text,timestamptz,text,text,text,text,text,text,text,timestamptz)
  from public, anon, authenticated;

create or replace function public.create_job(
  customer_id text, job_address text, job_phone text, service text, container_size text,
  driver_id text, truck_id text, dumpster_id text, schedule_at timestamptz,
  job_notes text default '', traffic text default '',
  customer_name text default null, rep_id text default null
) returns public.jobs language sql security definer set search_path = '' as $$
  select dispatch_internal.insert_dispatch_job(customer_id, job_address, job_phone, service,
    container_size, driver_id, truck_id, dumpster_id, schedule_at,
    job_notes, traffic, customer_name, rep_id, null, null, null, null);
$$;

create function public.create_container_swap(
  source_job_id text, replacement_id text, schedule_at timestamptz,
  driver_id text default null, truck_id text default null,
  pickup_at timestamptz default null, job_notes text default ''
) returns public.jobs language plpgsql security definer set search_path = '' as $$
declare
  source_job public.jobs;
  root_job public.jobs;
  outgoing public.container_placements;
  replacement public.dumpsters;
  swap_reference text;
  sequence_number integer := 1;
begin
  if not coalesce(public.has_permission('jobs'), false) then raise exception 'Jobs permission required'; end if;
  select * into source_job from public.jobs
    where id = source_job_id and deleted_at is null and status = 'complete';
  if not found then raise exception 'A completed delivery or swap is required'; end if;
  -- Serialize bookings in the same job family before choosing a suffix.
  select * into root_job from public.jobs
    where id = coalesce(source_job.swap_root_job_id, source_job.id) for update;
  select * into outgoing from public.container_placements p
    where p.delivered_job_id = source_job.id and p.retrieved_at is null
      and p.dumpster_id = source_job.assigned_dumpster_id
    for update;
  if not found then raise exception 'This job no longer has a container on site'; end if;
  if exists (
    select 1 from public.jobs j where j.swap_outgoing_placement_id = outgoing.id
      and j.deleted_at is null and j.status in ('pending', 'en_route', 'arrived')
  ) then
    raise exception 'A swap is already open for this container';
  end if;

  select * into replacement from public.dumpsters d
    where d.id = replacement_id and d.deleted_at is null and d.status = 'in_yard'
    for update;
  if not found or replacement.id = outgoing.dumpster_id or exists (
    select 1 from public.container_placements p
    where p.dumpster_id = replacement_id and p.retrieved_at is null
  ) then
    raise exception 'Choose an available replacement container from the yard';
  end if;

  loop
    swap_reference := root_job.reference || '-' || sequence_number;
    exit when not exists (select 1 from public.jobs j where j.reference = swap_reference);
    sequence_number := sequence_number + 1;
  end loop;

  return dispatch_internal.insert_dispatch_job(outgoing.customer_id, outgoing.address, source_job.phone,
    'Swap / Exchange', replacement.size, driver_id, truck_id, replacement_id, schedule_at,
    job_notes, source_job.traffic_instructions, null,
    (select id from public.users where id = source_job.sales_rep_id and status = 'active' and deleted_at is null),
    swap_reference, root_job.id, outgoing.id, pickup_at);
end;
$$;

revoke all on function public.create_container_swap(text,text,timestamptz,text,text,timestamptz,text)
  from public, anon;
grant execute on function public.create_container_swap(text,text,timestamptz,text,text,timestamptz,text)
  to authenticated;

-- Reuse the ordinary pending job editor for assignments and scheduling while
-- anchoring the work order to the customer/site that actually has the can.
create function public.validate_linked_swap() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  outgoing public.container_placements;
begin
  select * into outgoing from public.container_placements p
    where p.id = new.swap_outgoing_placement_id;
  if new.customer_id <> outgoing.customer_id or new.address <> old.address
    or new.assigned_dumpster_id = outgoing.dumpster_id then
    raise exception 'A linked swap must keep its customer and site and use a different replacement container';
  end if;
  if (new.assigned_dumpster_id is distinct from old.assigned_dumpster_id
      or new.dumpster_size is distinct from old.dumpster_size) and new.status = 'pending'
    and not exists (
      select 1 from public.dumpsters d
      where d.id = new.assigned_dumpster_id and d.deleted_at is null
        and d.status = 'in_yard' and d.size = new.dumpster_size
        and not exists (
          select 1 from public.container_placements p
          where p.dumpster_id = d.id and p.retrieved_at is null
        )
    ) then
    raise exception 'Choose an available replacement container of the selected size';
  end if;
  if new.status in ('en_route', 'arrived') and new.status <> old.status then
    if outgoing.retrieved_at is not null then
      raise exception 'The outgoing container is no longer on site';
    end if;
    if exists (
      select 1 from public.container_placements p
      where p.dumpster_id = new.assigned_dumpster_id and p.retrieved_at is null
    ) then
      raise exception 'The replacement container is already on site';
    end if;
  end if;
  return new;
end;
$$;

create trigger jobs_validate_linked_swap before update of
  customer_id, address, assigned_dumpster_id, dumpster_size, status on public.jobs
  for each row when (old.swap_outgoing_placement_id is not null)
  execute function public.validate_linked_swap();

revoke all on function public.validate_linked_swap() from public, anon, authenticated;

create or replace function public.sync_container_placement() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  container text := new.assigned_dumpster_id;
  open_at_site text[];
  outgoing public.container_placements;
begin
  if new.status <> 'complete' or old.status = 'complete' then return new; end if;
  if new.deleted_at is not null then return new; end if;

  if new.service_type = 'Pick-Up' then
    if container is not null then
      update public.container_placements
        set retrieved_at = new.updated_at, retrieved_job_id = new.id
        where dumpster_id = container and retrieved_at is null;
      if found then return new; end if;
    end if;
    -- The named can was not out (or none was named). If exactly one can is
    -- standing at this customer's address, that is the one the driver brought
    -- back. With several, guessing would close the wrong rental, so leave them
    -- for dispatch to see on the On Site panel.
    select array_agg(id) into open_at_site from public.container_placements
      where retrieved_at is null
        and customer_id = new.customer_id
        and lower(trim(address)) = lower(trim(new.address));
    if coalesce(array_length(open_at_site, 1), 0) = 1 then
      update public.container_placements
        set retrieved_at = new.updated_at, retrieved_job_id = new.id
        where id = open_at_site[1];
    end if;
    return new;
  end if;

  if container is null then return new; end if;

  if new.service_type = 'Delivery' then
    -- Close anything still open for this container before opening the next
    -- span; an unclosed prior placement means a pick-up went unrecorded, and
    -- the partial unique index would otherwise reject the new row outright.
    update public.container_placements
      set retrieved_at = new.updated_at
      where dumpster_id = container and retrieved_at is null;
    insert into public.container_placements(
      customer_id, dumpster_id, address, delivered_job_id, delivered_at,
      expected_pickup_at, pickup_status
    ) values (
      new.customer_id, container, new.address, new.id, new.updated_at,
      new.expected_pickup_at,
      case when new.expected_pickup_at is null then 'not_scheduled' else 'scheduled' end
    );

  elsif new.service_type = 'Swap / Exchange' then
    if new.swap_outgoing_placement_id is not null then
      select * into outgoing from public.container_placements p
        where p.id = new.swap_outgoing_placement_id and p.retrieved_at is null
        for update;
      if not found or outgoing.customer_id <> new.customer_id
        or lower(trim(outgoing.address)) <> lower(trim(new.address))
        or outgoing.dumpster_id = container then
        raise exception 'The outgoing container is no longer available for this swap';
      end if;
      -- Lock the replacement so overlapping completions can't open it twice.
      perform 1 from public.dumpsters d
        where d.id = container and d.deleted_at is null and d.status <> 'in_shop'
          and (d.current_job_id = new.id or not exists (
            select 1 from public.jobs held
            where held.id = d.current_job_id and held.status in ('en_route','arrived')
          ))
        for update;
      if not found or exists (
        select 1 from public.container_placements p
        where p.dumpster_id = container and p.retrieved_at is null
      ) then
        raise exception 'The replacement container is unavailable';
      end if;
      update public.container_placements
        set retrieved_at = new.updated_at, retrieved_job_id = new.id, pickup_status = 'retrieved'
        where id = outgoing.id;
    else
      -- Older swap jobs have no outgoing placement. A site with several
      -- containers needs the linked workflow so one swap cannot close them all.
      select array_agg(id) into open_at_site from public.container_placements
        where retrieved_at is null and customer_id = new.customer_id
          and lower(trim(address)) = lower(trim(new.address)) and dumpster_id <> container;
      if cardinality(open_at_site) > 1 then
        raise exception 'More than one container is on site. Create a swap from the job for the outgoing container.';
      end if;
      update public.container_placements
        set retrieved_at = new.updated_at, retrieved_job_id = new.id, pickup_status = 'retrieved'
        where id = open_at_site[1] and retrieved_at is null;
      update public.container_placements set retrieved_at = new.updated_at
        where dumpster_id = container and retrieved_at is null;
    end if;
    insert into public.container_placements(
      customer_id, dumpster_id, address, delivered_job_id, delivered_at,
      expected_pickup_at, pickup_status
    ) values (
      new.customer_id, container, new.address, new.id, new.updated_at,
      new.expected_pickup_at,
      case when new.expected_pickup_at is null then 'not_scheduled' else 'scheduled' end
    );

  elsif new.service_type = 'Relocation' then
    -- The same can moves to a new address on the same rental, so the span
    -- continues and only the address changes.
    update public.container_placements
      set address = new.address
      where dumpster_id = container and retrieved_at is null;
  end if;

  return new;
end;
$$;
