begin;
select plan(25);
create function pg_temp.as_user(auth_id text) returns void language sql as $$
  select set_config('request.jwt.claims',json_build_object('sub',auth_id,'role','authenticated','aal','aal1')::text,true);
$$;
create function pg_temp.payload(kind text, size text, phone text default '+17025550123') returns jsonb language sql stable as $$
  select jsonb_build_object('kind',kind,'name','Fixture','phone',phone,'address','1 Test Way','city','Las Vegas',
    'date',((now() at time zone 'America/Los_Angeles')::date+2)::text,'size',size,'jobReference','TEST-101')
$$;
insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
 ('00000000-0000-0000-0000-000000000000','50000000-0000-0000-0000-000000000081','authenticated','authenticated','intake-disp@example.invalid','',now(),'{}','{}',now(),now()),
 ('00000000-0000-0000-0000-000000000000','50000000-0000-0000-0000-000000000082','authenticated','authenticated','intake-driver@example.invalid','',now(),'{}','{}',now(),now());
insert into public.users(id,auth_user_id,employee_id,full_name,email,role,access_role,permission_overrides,status,initials) values
 ('intake-disp','50000000-0000-0000-0000-000000000081','INTAKE-DISP','Intake Dispatch','intake-disp@example.invalid','dispatcher','dispatcher','{}','active','ID'),
 ('intake-driver','50000000-0000-0000-0000-000000000082','INTAKE-DRV','Intake Driver','intake-driver@example.invalid','driver','driver','{}','active','IV');
insert into public.dumpsters(id,code,size,status) values ('intake-can','INTAKE-CAN','20 Yard','in_yard');
select ok(not has_table_privilege('anon','public.website_service_requests','SELECT'),'anonymous cannot read');
select ok(not has_function_privilege('anon','public.website_submit_request(uuid,jsonb)','EXECUTE'),'anonymous cannot submit directly');
select ok(not has_table_privilege('authenticated','public.website_service_requests','INSERT,DELETE'),'staff cannot fabricate or delete intake');
select ok(not has_column_privilege('authenticated','public.website_service_requests','payload','UPDATE'),'staff cannot rewrite customer request');
select is(public.website_submit_request('10000000-0000-4000-8000-000000000001',pg_temp.payload('delivery','20 Yard')),'unavailable','initial pause blocks requests');
update public.website_availability_settings set requests_paused=false,daily_capacity=10,lead_days=0,reserve_20=1 where id;
select is((public.website_public_availability((now() at time zone 'America/Los_Angeles')::date+2)->>'delivery20')::boolean,false,'reserve excludes only can');
update public.website_availability_settings set reserve_20=0 where id;
create temp table before_counts as select (select count(*) from public.jobs) jobs,(select count(*) from public.invoices) invoices,(select count(*) from public.customers) customers;
set local role service_role;
select is(public.website_submit_request('10000000-0000-4000-8000-000000000001',pg_temp.payload('delivery','20 Yard')),'accepted','request enters pending queue');
select is(public.website_submit_request('10000000-0000-4000-8000-000000000001',pg_temp.payload('delivery','20 Yard')),'accepted','retry idempotent');
select is(public.website_submit_request('10000000-0000-4000-8000-000000000001',pg_temp.payload('pickup','')),'conflict','same ID different payload is rejected');
select is(public.website_submit_request('10000000-0000-4000-8000-000000000002',pg_temp.payload('delivery','20 Yard')),'unavailable','another pending request holds last candidate');
select is(public.website_submit_request('10000000-0000-4000-8000-000000000003',pg_temp.payload('swap','')),'accepted','existing customer swap remains pending for verification');
reset role;
select is((select count(*) from public.website_service_requests),2::bigint,'only two pending requests');
select ok((select (select count(*) from public.jobs)=jobs and (select count(*) from public.invoices)=invoices and (select count(*) from public.customers)=customers from before_counts),'no operational records created');
insert into public.customers(id,name) values ('intake-customer','Intake Fixture');
insert into public.jobs(id,reference,customer_id,address,service_type,dumpster_size,scheduled_for)
values ('intake-job','#9181','intake-customer','1 Test Way','Delivery','20 Yard',now()),
       ('intake-other','#9182','intake-customer','1 Test Way','Delivery','40 Yard',now());
insert into public.website_service_requests(id,payload) values ('10000000-0000-4000-8000-000000000004',pg_temp.payload('delivery','20 Yard'));
set local role authenticated;
select pg_temp.as_user('50000000-0000-0000-0000-000000000082');
select is((select count(*) from public.website_service_requests),0::bigint,'driver cannot see PII');
select pg_temp.as_user('50000000-0000-0000-0000-000000000081');
select is((select count(*) from public.website_service_requests),3::bigint,'dispatcher sees queue');
select lives_ok($$update public.website_service_requests set status='contacted' where id='10000000-0000-4000-8000-000000000001'$$,'dispatcher marks contacted');
select is((select reviewed_by_id from public.website_service_requests where id='10000000-0000-4000-8000-000000000001'),'intake-disp','actor stamped');
select is((select revision from public.website_service_requests where id='10000000-0000-4000-8000-000000000001'),1,'revision stamped');
select throws_ok($$update public.website_service_requests set status='closed' where id='10000000-0000-4000-8000-000000000001'$$,'23514','Select a matching existing dispatch job','cannot close without job');
select throws_ok($$update public.website_service_requests set status='closed',linked_job_id='intake-other' where id='10000000-0000-4000-8000-000000000001'$$,'23514','Select a matching existing dispatch job','wrong size rejected');
select lives_ok($$update public.website_service_requests set status='closed',linked_job_id='intake-job' where id='10000000-0000-4000-8000-000000000001'$$,'dispatcher links matching job');
select is((select linked_job_reference from public.website_service_requests where id='10000000-0000-4000-8000-000000000001'),'#9181','actual reference stamped');
select throws_ok($$update public.website_service_requests set status='closed',linked_job_id='intake-job' where id='10000000-0000-4000-8000-000000000004'$$,'23505',null,'same job cannot be linked twice');
select ok(not has_column_privilege('authenticated','public.website_service_requests','linked_job_reference','UPDATE'),'cannot fabricate job reference');
reset role;
select ok((select count(*) from public.jobs where customer_id='intake-customer')=2 and (select count(*) from public.invoices)= (select invoices from before_counts),'link does not create jobs or invoices');
select * from finish();
rollback;
