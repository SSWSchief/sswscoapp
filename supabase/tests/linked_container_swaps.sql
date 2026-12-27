begin;
select plan(33);

insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values ('00000000-0000-0000-0000-000000000000','50000000-0000-0000-0000-000000000081','authenticated','authenticated','swaps-dispatch@example.invalid','',now(),'{}','{}',now(),now());
insert into public.users(id,auth_user_id,employee_id,full_name,email,role,access_role,permission_overrides,status,initials)
values ('swaps-dispatch','50000000-0000-0000-0000-000000000081','SWP-DISP','Swap Dispatch','swaps-dispatch@example.invalid','dispatcher','dispatcher','{}','active','SD');
insert into public.customers(id,name) values ('swaps-customer','Swap Customer');
insert into public.dumpsters(id,code,size) values
  ('swaps-a','SWP-A','20 Yard'), ('swaps-b','SWP-B','40 Yard'),
  ('swaps-c','SWP-C','20 Yard'), ('swaps-other','SWP-OTHER','20 Yard');
insert into public.jobs(id,reference,customer_id,address,phone,service_type,dumpster_size,assigned_dumpster_id,scheduled_for,traffic_instructions)
values ('swaps-root','#9073','swaps-customer','25 Swap Way','702-555-0100','Delivery','20 Yard','swaps-a',now(),'Use east gate'),
       ('swaps-other-job','#9074','swaps-customer','25 Swap Way','702-555-0100','Delivery','20 Yard','swaps-other',now(),'Use east gate');

-- A job completed months ago but scheduled on a different day.
insert into public.jobs(id,reference,customer_id,address,service_type,dumpster_size,scheduled_for,status)
values ('swaps-old','#9075','swaps-customer','25 Swap Way','Delivery','20 Yard',now()-interval '100 days','complete');
insert into public.job_events(job_id,event_type,occurred_at)
values ('swaps-old','completed',now()-interval '90 days');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"50000000-0000-0000-0000-000000000081","role":"authenticated","aal":"aal1"}',true);
select public.advance_job_as_dispatch('swaps-root','complete');
select public.advance_job_as_dispatch('swaps-other-job','complete');

select is((public.create_container_swap('swaps-root','swaps-b',now())).reference,'#9073-1','first swap gets a separate reference under the original job');
select is((select phone || ' ' || traffic_instructions from public.jobs where reference='#9073-1'),
  '702-555-0100 Use east gate','booking carries over phone and access instructions');
select is((select status::text from public.jobs where reference='#9073-1'),'pending','request remains pending');
select is((select count(*) from public.container_placements where dumpster_id='swaps-a' and retrieved_at is null),
  1::bigint,'request leaves the outgoing can on site');
select throws_ok($$select public.create_container_swap('swaps-root','swaps-c',now())$$,
  'A swap is already open for this container','duplicate request is refused');
select lives_ok($$select public.advance_job_as_dispatch((select id from public.jobs where reference='#9073-1'),'complete')$$,
  'dispatch can complete the swap through the normal workflow');
select is((select retrieved_job_id from public.container_placements where dumpster_id='swaps-a'),
  (select id from public.jobs where reference='#9073-1'),'completion closes the selected rental');
select is((select retrieved_at is null from public.container_placements where dumpster_id='swaps-other'),
  true,'another container at the same address remains on site');
select is((select status::text from public.dumpsters where id='swaps-a'),'in_yard','outgoing can returns to the yard');
select is((select status::text from public.dumpsters where id='swaps-b'),'out','replacement goes on site');
select is((public.create_container_swap((select id from public.jobs where reference='#9073-1'),'swaps-c',now())).reference,
  '#9073-2','the next swap uses the same parent and the next suffix');

select is((select status::text from public.jobs where id='swaps-root'),'complete','original delivery stays complete');
select is((select count(*) from public.container_placements where dumpster_id='swaps-b' and retrieved_at is null and delivered_job_id=(select id from public.jobs where reference='#9073-1')),1::bigint,'replacement has its own active rental linked to the completed swap');
select lives_ok($$select public.advance_job_as_dispatch((select id from public.jobs where reference='#9073-2'),'complete')$$,'second swap completes');
select is((select status::text from public.dumpsters where id='swaps-b'),'in_yard','second swap returns its outgoing container to the yard');
select is((select status::text from public.dumpsters where id='swaps-c'),'out','second replacement is at the site');
select is((select count(*) from public.container_placements where dumpster_id in ('swaps-a','swaps-b','swaps-c') and retrieved_at is null),1::bigint,'only one active rental remains in the swap chain');

-- History-only correction can refer to a container currently out at another rental.
select is((public.record_historical_swap('swaps-root','swaps-other',(now() at time zone 'America/Los_Angeles')::date,'Missed historical swap')).reference,'#9073-3','history correction uses next linked reference');
select is((select status::text from public.jobs where reference='#9073-3'),'complete','historical record is completed immediately');
select is((select historical_swap_source_job_id from public.jobs where reference='#9073-3'),'swaps-root','historical record retains original source job');
select is((select count(*) from public.container_placements where delivered_job_id=(select id from public.jobs where reference='#9073-3')),0::bigint,'historical swap creates no live placement');
select is((select current_job_id from public.dumpsters where id='swaps-other'),'swaps-other-job','replacement currently out stays at its real job');
select is((select count(*) from public.container_placements where dumpster_id in ('swaps-a','swaps-b','swaps-c','swaps-other') and retrieved_at is null),2::bigint,'live placement count stays unchanged');
select is((select count(*) from public.notifications where related_job_id=(select id from public.jobs where reference='#9073-3')),0::bigint,'history correction does not send notifications');
select throws_ok($$select public.record_historical_swap('swaps-root','swaps-other',(now() at time zone 'America/Los_Angeles')::date,'Duplicate')$$,'This past swap has already been recorded','duplicate correction is refused');
select is((select count(*) from public.completed_job_history() h where h.job->>'customer_id'='swaps-customer'),6::bigint,'lifetime completed jobs includes historical swap and original jobs');
select is((select count(*) from public.completed_job_history((now() at time zone 'America/Los_Angeles')::date::timestamp at time zone 'America/Los_Angeles',((now() at time zone 'America/Los_Angeles')::date+1)::timestamp at time zone 'America/Los_Angeles') h where h.job->>'reference'='#9073-3'),1::bigint,'inclusive Pacific date range contains historical swap');
select is((select count(*) from public.completed_job_history(now()+interval '1 day',now()+interval '2 days') h where h.job->>'customer_id'='swaps-customer'),0::bigint,'future date range excludes completed history');

select is((select count(*) from public.completed_job_history() h where h.job_id='swaps-old'),1::bigint,'lifetime includes jobs outside dispatch window');
select is((select count(*) from public.completed_job_history(now()-interval '91 days',now()-interval '89 days') h where h.job_id='swaps-old'),1::bigint,'range uses actual completion date');
select is((select count(*) from public.completed_job_history(now()-interval '101 days',now()-interval '99 days') h where h.job_id='swaps-old'),0::bigint,'range does not mistake scheduled date for completion');

select set_config('request.jwt.claims','{"sub":"50000000-0000-0000-0000-0000000000ff","role":"authenticated","aal":"aal1"}',true);
select throws_ok($$select public.create_container_swap('swaps-root','swaps-c',now())$$,
  'Jobs permission required','a caller with no active employee profile cannot order a swap');

select throws_ok($$select public.record_historical_swap('swaps-root','swaps-c',(now() at time zone 'America/Los_Angeles')::date,'No permission')$$,'Jobs permission required','unprivileged caller cannot record historical swap');

select * from finish();
rollback;
