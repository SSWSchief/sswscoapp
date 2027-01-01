-- Additive request audit and alert fan-out. Existing jobs, payments, settings and notifications are untouched.
create schema website_intake_private;
revoke all on schema website_intake_private from public, anon, authenticated;
create table public.website_request_events (
  request_id uuid not null references public.website_service_requests(id),
  revision integer not null check(revision>=0),
  status text not null check(status in ('pending','contacted','closed','declined')),
  occurred_at timestamptz not null,
  actor_id text,
  actor_name text,
  linked_job_reference text,
  primary key(request_id,revision)
);
alter table public.website_request_events enable row level security;
revoke all on public.website_request_events from public, anon, authenticated;
grant select on public.website_request_events to authenticated;
create policy website_request_events_staff_read on public.website_request_events for select to authenticated
 using (auth.uid() is not null and public.has_permission('jobs') is true and public.has_permission('dumpsters') is true);
-- Preserve existing requests, if any, with only the facts actually recorded.
insert into public.website_request_events(request_id,revision,status,occurred_at)
 select id,0,'pending',created_at from public.website_service_requests;
insert into public.website_request_events(request_id,revision,status,occurred_at,actor_id,actor_name,linked_job_reference)
 select r.id,r.revision,r.status,coalesce(r.reviewed_at,r.created_at),r.reviewed_by_id,u.full_name,r.linked_job_reference
 from public.website_service_requests r left join public.users u on u.id=r.reviewed_by_id where r.revision>0;
-- Trigger-only privileged function, outside exposed schemas. No direct execution grant.
-- No customer name, contact information or address is placed in notifications or push payloads.
create function website_intake_private.record_request_event() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op='INSERT' then
    insert into public.website_request_events(request_id,revision,status,occurred_at)
      values(new.id,new.revision,new.status,new.created_at);
    insert into public.notifications(id,recipient_user_id,source_role,category,title,body,requires_acknowledgement)
      select 'website-request:'||new.id::text||':'||u.id,u.id,'dispatcher','dispatch_update',
        case new.payload->>'kind' when 'delivery' then 'New website rental request' when 'swap' then 'New website swap request' else 'New website pickup request' end,
        case new.payload->>'kind' when 'delivery' then new.payload->>'size'||' · ' else '' end
          || (new.payload->>'city') ||' · '||(new.payload->>'date')||' · Awaiting dispatch review', true
      from public.users u
      where u.status='active' and u.deleted_at is null and u.auth_user_id is not null
        and u.access_role in ('admin','dispatcher')
        and coalesce((u.permission_overrides->>'jobs')::boolean,true)
        and coalesce((u.permission_overrides->>'dumpsters')::boolean,true)
      on conflict(id) do nothing;
  else
    insert into public.website_request_events(request_id,revision,status,occurred_at,actor_id,actor_name,linked_job_reference)
      values(new.id,new.revision,new.status,new.reviewed_at,new.reviewed_by_id,
        (select u.full_name from public.users u where u.id=new.reviewed_by_id),new.linked_job_reference);
  end if;
  return new;
end;
$$;
revoke all on function website_intake_private.record_request_event() from public, anon, authenticated, service_role;
create trigger website_request_event_after_write after insert or update on public.website_service_requests
 for each row execute function website_intake_private.record_request_event();
