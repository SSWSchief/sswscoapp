begin;
select plan(15);
create function pg_temp.as_user(auth_id text) returns void language sql as $$
  select set_config('request.jwt.claims',json_build_object('sub',auth_id,'role','authenticated','aal','aal2')::text,true);
$$;
create function pg_temp.alert_payload(kind text) returns jsonb language sql stable as $$
  select jsonb_build_object('kind',kind,'name','Private Fixture Name','phone','+17025550123','address','1 Private Fixture Way','city','Las Vegas',
    'date',((now() at time zone 'America/Los_Angeles')::date+2)::text,'size','20 Yard','jobReference','TEST-101')
$$;
insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
select '00000000-0000-0000-0000-000000000000',('52000000-0000-0000-0000-00000000000'||n)::uuid,'authenticated','authenticated',
 'alert-'||n||'@example.invalid','',now(),'{}','{}',now(),now() from generate_series(1,4) n;
insert into public.users(id,auth_user_id,employee_id,full_name,email,role,access_role,permission_overrides,status,initials) values
 ('alert-dispatch','52000000-0000-0000-0000-000000000001','ALERT-DISP','Alert Dispatch','alert-1@example.invalid','dispatcher','dispatcher','{}','active','AD'),
 ('alert-admin','52000000-0000-0000-0000-000000000002','ALERT-ADMIN','Alert Admin','alert-2@example.invalid','management','admin','{}','active','AA'),
 ('alert-driver','52000000-0000-0000-0000-000000000003','ALERT-DRV','Alert Driver','alert-3@example.invalid','driver','driver','{}','active','AV'),
 ('alert-denied','52000000-0000-0000-0000-000000000004','ALERT-DENIED','Alert Denied','alert-4@example.invalid','dispatcher','dispatcher','{"dumpsters":false}','active','AX');
insert into public.dumpsters(id,code,size,status) values ('alert-can','ALERT-CAN','20 Yard','in_yard');
update public.website_availability_settings set requests_paused=false,daily_capacity=10,lead_days=0 where id;
create temp table alert_counts as select (select count(*) from public.jobs) jobs,(select count(*) from public.invoices) invoices,(select count(*) from public.customers) customers,(select count(*) from public.invoice_payments) payments;
set local role service_role;
select is(public.website_submit_request('20000000-0000-4000-8000-000000000001',pg_temp.alert_payload('delivery')),'accepted','delivery accepted');
select is(public.website_submit_request('20000000-0000-4000-8000-000000000001',pg_temp.alert_payload('delivery')),'accepted','idempotent retry');
select is(public.website_submit_request('20000000-0000-4000-8000-000000000002',pg_temp.alert_payload('swap')),'accepted','swap accepted');
select is(public.website_submit_request('20000000-0000-4000-8000-000000000003',pg_temp.alert_payload('pickup')),'accepted','pickup accepted');
reset role;
select is((select count(*) from public.notifications where id like 'website-request:20000000-%' and recipient_user_id='alert-dispatch'),3::bigint,'dispatch gets exactly one alert per request');
select is((select count(*) from public.notifications where id like 'website-request:20000000-%' and recipient_user_id='alert-admin'),3::bigint,'management gets alerts');
select is((select count(*) from public.notifications where id like 'website-request:20000000-%' and recipient_user_id in ('alert-driver','alert-denied')),0::bigint,'driver and denied staff get no alerts');
select ok(not exists(select 1 from public.notifications where id like 'website-request:20000000-%' and (body like '%Private Fixture%' or body like '%5550123%' or related_job_id is not null)),'no PII or fabricated jobs in alert');
select is((select count(*) from public.website_request_events where request_id::text like '20000000-%'),3::bigint,'one created event per request');
select ok(not has_table_privilege('anon','public.website_request_events','SELECT') and not has_table_privilege('authenticated','public.website_request_events','INSERT,UPDATE,DELETE'),'history is private and append-only');
set local role authenticated;
select pg_temp.as_user('52000000-0000-0000-0000-000000000003');
select is((select count(*) from public.website_request_events where request_id::text like '20000000-%'),0::bigint,'driver cannot read review history');
select pg_temp.as_user('52000000-0000-0000-0000-000000000001');
select lives_ok($$update public.website_service_requests set status='contacted' where id='20000000-0000-4000-8000-000000000001'$$,'dispatch reviews request');
select pg_temp.as_user('52000000-0000-0000-0000-000000000002');
select lives_ok($$update public.website_service_requests set status='declined' where id='20000000-0000-4000-8000-000000000001'$$,'management declines request');
select is((select string_agg(status||':'||coalesce(actor_name,'Website'),',' order by revision) from public.website_request_events where request_id='20000000-0000-4000-8000-000000000001'),'pending:Website,contacted:Alert Dispatch,declined:Alert Admin','both reviewers and full transition history preserved');
reset role;
select ok((select (select count(*) from public.jobs)=jobs and (select count(*) from public.invoices)=invoices and (select count(*) from public.customers)=customers and (select count(*) from public.invoice_payments)=payments from alert_counts),'no jobs, invoices, customers or payments created');
select * from finish();
rollback;
