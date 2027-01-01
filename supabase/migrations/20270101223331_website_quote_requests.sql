-- Independent website quote inbox; no reservations, jobs, customers, invoices or payments.
create table public.website_quote_requests(
 id uuid primary key,
 payload jsonb not null check(jsonb_typeof(payload)='object' and octet_length(payload::text)<=8192
  and length(coalesce(payload->>'name','')) between 1 and 120
  and coalesce(payload->>'phone','') ~ '^\+1[0-9]{10}$'
  and coalesce(payload->>'formType','') in ('general','commercial','residential')),
 status text not null default 'pending' check(status in ('pending','contacted','quoted','closed')),
 revision integer not null default 0 check(revision>=0),
 created_at timestamptz not null default now(),
 reviewed_at timestamptz,
 reviewed_by_id text
);
create index website_quote_queue_idx on public.website_quote_requests(status,created_at,id);
create index website_quote_phone_idx on public.website_quote_requests((payload->>'phone'),created_at);
alter table public.website_quote_requests enable row level security;
revoke all on public.website_quote_requests from public,anon,authenticated,service_role;
grant select,update(status) on public.website_quote_requests to authenticated;
grant select,insert on public.website_quote_requests to service_role;
create policy website_quotes_staff_read on public.website_quote_requests for select to authenticated
 using (auth.uid() is not null and public.has_permission('jobs') is true and public.has_permission('dumpsters') is true);
create policy website_quotes_staff_update on public.website_quote_requests for update to authenticated
 using (auth.uid() is not null and public.has_permission('jobs') is true and public.has_permission('dumpsters') is true)
 with check (auth.uid() is not null and public.has_permission('jobs') is true and public.has_permission('dumpsters') is true);
create function public.stamp_website_quote_review() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if not ((old.status='pending' and new.status in ('contacted','quoted','closed'))
   or (old.status='contacted' and new.status in ('quoted','closed'))
   or (old.status='quoted' and new.status='closed')) then
  raise exception using errcode='23514',message='Invalid quote transition';
 end if;
 new.revision:=old.revision+1;
 new.reviewed_at:=clock_timestamp();
 new.reviewed_by_id:=public.current_app_user_id();
 return new;
end; $$;
revoke all on function public.stamp_website_quote_review() from public,anon,authenticated,service_role;
create trigger website_quote_review before update on public.website_quote_requests for each row execute function public.stamp_website_quote_review();
-- Single transaction: stable reference, idempotent retries, rate limits and staff notification.
create function public.website_submit_quote(request_id uuid,request_payload jsonb) returns text
language plpgsql security invoker set search_path='' as $$
declare existing jsonb;
begin
 perform pg_advisory_xact_lock(784532194::bigint);
 select payload into existing from public.website_quote_requests where id=request_id;
 if found then return case when existing=request_payload then 'duplicate' else 'conflict' end; end if;
 if request_id is null or jsonb_typeof(request_payload)<>'object' or octet_length(request_payload::text)>8192 then return 'invalid'; end if;
 if (select count(*) from public.website_quote_requests where created_at>now()-interval '1 minute')>=20
  or (select count(*) from public.website_quote_requests where payload->>'phone'=request_payload->>'phone' and created_at>now()-interval '1 hour')>=5 then return 'rate_limited'; end if;
 insert into public.website_quote_requests(id,payload) values(request_id,request_payload);
 insert into public.notifications(id,recipient_user_id,source_role,category,title,body,requires_acknowledgement)
 select 'website-quote:'||request_id::text||':'||u.id,u.id,'dispatcher','dispatch_update',
 'New website quote request','A new quote is waiting in the Website Quotes inbox.',true
 from public.users u where u.status='active' and u.deleted_at is null and u.auth_user_id is not null
 and u.access_role in ('admin','dispatcher')
 and coalesce((u.permission_overrides->>'jobs')::boolean,true)
 and coalesce((u.permission_overrides->>'dumpsters')::boolean,true)
 on conflict(id) do nothing;
 return 'accepted';
exception when check_violation or not_null_violation then return 'invalid';
end; $$;
revoke all on function public.website_submit_quote(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.website_submit_quote(uuid,jsonb) to service_role;
