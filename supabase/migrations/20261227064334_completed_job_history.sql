-- Historical swap records are completed on insertion, not through dispatch's
-- status transition. They never operate a current rental or send a booking alert.
alter table public.jobs add column historical_swap_source_job_id text references public.jobs(id);
alter table public.jobs drop constraint jobs_linked_swap_details;
alter table public.jobs add constraint jobs_linked_swap_details check (
  (swap_root_job_id is null and swap_outgoing_placement_id is null and historical_swap_source_job_id is null)
  or (swap_root_job_id is not null and service_type = 'Swap / Exchange' and assigned_dumpster_id is not null
    and ((swap_outgoing_placement_id is not null and historical_swap_source_job_id is null)
      or (swap_outgoing_placement_id is null and historical_swap_source_job_id is not null and status = 'complete')))
);

create function public.completed_job_history(from_at timestamptz default null, through_at timestamptz default null)
returns table(job_id text, job jsonb, completed_at timestamptz, estimated_date boolean)
language sql stable security invoker set search_path = '' as $$
  select j.id, to_jsonb(j), coalesce(e.occurred_at,j.scheduled_for), e.occurred_at is null
  from public.jobs j
  left join public.job_events e on e.job_id=j.id and e.event_type='completed'
  where j.status='complete' and j.deleted_at is null and j.archived_at is null
    and coalesce(public.has_permission('jobs'),false)
    and (from_at is null or coalesce(e.occurred_at,j.scheduled_for)>=from_at)
    and (through_at is null or coalesce(e.occurred_at,j.scheduled_for)<through_at)
  order by coalesce(e.occurred_at,j.scheduled_for) desc,j.id;
$$;
revoke all on function public.completed_job_history(timestamptz,timestamptz) from public, anon;
grant execute on function public.completed_job_history(timestamptz,timestamptz) to authenticated;

create function public.record_historical_swap(source_job_id text, replacement_id text, completed_on date, correction_reason text)
returns public.jobs language plpgsql security definer set search_path = '' as $$
declare
  source_job public.jobs;
  root_job public.jobs;
  replacement public.dumpsters;
  created public.jobs;
  actor text := public.current_app_user_id();
  completed_at timestamptz;
  original_completed_at timestamptz;
  swap_reference text;
  sequence_number int := 1;
begin
  if auth.uid() is null or not coalesce(public.has_permission('jobs'),false) then raise exception 'Jobs permission required'; end if;
  if length(trim(coalesce(correction_reason,''))) < 3 then raise exception 'A correction reason is required'; end if;
  select * into source_job from public.jobs where id=source_job_id and deleted_at is null
    and status='complete' and service_type in ('Delivery','Swap / Exchange');
  if not found then raise exception 'A completed delivery or swap is required'; end if;
  select * into root_job from public.jobs where id=coalesce(source_job.swap_root_job_id,source_job.id) for update;
  select coalesce((select e.occurred_at from public.job_events e where e.job_id=source_job.id and e.event_type='completed'),source_job.scheduled_for)
    into original_completed_at;
  if completed_on is null or completed_on < (least(original_completed_at,source_job.scheduled_for) at time zone 'America/Los_Angeles')::date
    or completed_on > (now() at time zone 'America/Los_Angeles')::date then
    raise exception 'Choose a date from the original job through today';
  end if;
  completed_at := completed_on::timestamp at time zone 'America/Los_Angeles';
  select * into replacement from public.dumpsters where id=replacement_id and deleted_at is null;
  if not found or replacement.id = source_job.assigned_dumpster_id then raise exception 'Choose a different replacement container'; end if;
  if exists (select 1 from public.jobs j where j.historical_swap_source_job_id=source_job.id
    and j.assigned_dumpster_id=replacement.id and j.scheduled_for=completed_at and j.deleted_at is null) then
    raise exception 'This past swap has already been recorded';
  end if;
  loop
    swap_reference := root_job.reference || '-' || sequence_number;
    exit when not exists (select 1 from public.jobs j where j.reference=swap_reference);
    sequence_number := sequence_number + 1;
  end loop;
  insert into public.jobs(reference,customer_id,address,phone,service_type,dumpster_size,assigned_dumpster_id,
    scheduled_for,status,notes,traffic_instructions,sales_rep_id,created_by_id,swap_root_job_id,historical_swap_source_job_id)
  values(swap_reference,source_job.customer_id,source_job.address,source_job.phone,'Swap / Exchange',replacement.size,
    replacement.id,completed_at,'complete',trim(correction_reason),source_job.traffic_instructions,
    source_job.sales_rep_id,actor,root_job.id,source_job.id)
  returning * into created;
  insert into public.job_events(job_id,event_type,occurred_at) values (created.id,'created',now()),(created.id,'completed',completed_at);
  insert into public.job_activities(job_id,actor_id,actor_name,activity_type,body,dispatch_notified)
    select created.id,actor,u.full_name,'completed','Historical swap recorded from '||source_job.reference||': '||trim(correction_reason),false
    from public.users u where u.id=actor;
  perform public.write_audit('jobs',created.id,'create',null,to_jsonb(created),trim(correction_reason));
  return created;
end;
$$;
revoke all on function public.record_historical_swap(text,text,date,text) from public, anon;
grant execute on function public.record_historical_swap(text,text,date,text) to authenticated;
