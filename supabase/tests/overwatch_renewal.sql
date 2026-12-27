begin;
select plan(10);

-- Local test only. Owner profile metadata is seeded by the schema migration.
insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values ('00000000-0000-0000-0000-000000000000','50000000-0000-0000-0000-000000000095','authenticated','authenticated','amarshall@sswsco.com','',now(),'{}','{}',now(),now());
update public.users set auth_user_id='50000000-0000-0000-0000-000000000095' where lower(email)='amarshall@sswsco.com';
insert into public.customers(id,name) values ('oauth-renew-test','OAuth Test Customer');
insert into public.jobs(id,reference,customer_id,address,phone,service_type,dumpster_size,scheduled_for,status)
values ('oauth-renew-test','#9081','oauth-renew-test','Test Way','702-555-0100','Delivery','20 Yard',now(),'complete');
insert into overwatch_connector.codes(digest,owner,challenge,scopes,expires_at)
values (repeat('1',64),'50000000-0000-0000-0000-000000000095',
 translate(encode(sha256(convert_to(repeat('v',43),'UTF8')),'base64'),'+/=','-_'),'overwatch.read',now()+interval '5 minutes');

select is(public.overwatch_connector_exchange('authorization_code',repeat('1',64),repeat('w',43),repeat('2',64),repeat('3',64)),null::text,'wrong verifier rejected');
select is(public.overwatch_connector_exchange('authorization_code',repeat('1',64),repeat('v',43),repeat('2',64),repeat('3',64)),'overwatch.read','standard read scope grant remains unchanged');
select ok(exists(select 1 from overwatch_connector.tokens where refresh_digest=repeat('3',64) and refresh_until>now()+interval '29 days'),'standard read grant has refresh credential');
select is((public.overwatch_connector_read(repeat('2',64),'summary','',1,0)#>>'{rows,0,completed_jobs}')::bigint,
 (select count(*) from public.jobs where deleted_at is null and status::text='complete'),'summary counts real completed status');
update overwatch_connector.tokens set access_until=now()-interval '1 second',refresh_until=now()+interval '1 day' where access_digest=repeat('2',64);
select is(public.overwatch_connector_exchange('refresh_token',repeat('3',64),null,repeat('4',64),repeat('5',64)),'overwatch.read','refresh works after access expiry');
select ok(exists(select 1 from overwatch_connector.tokens where refresh_digest=repeat('5',64) and refresh_until>now()+interval '29 days'),'rotation renews inactivity deadline');
select is(public.overwatch_connector_read(repeat('2',64),'check','',1,0),null::jsonb,'old access credential is retired');
select is(public.overwatch_connector_exchange('refresh_token',repeat('3',64),null,repeat('6',64),repeat('7',64)),null::text,'old refresh credential cannot be replayed');
select ok(public.overwatch_connector_read(repeat('4',64),'summary','',1,0) is not null,'rotated token reads summary');
update overwatch_connector.tokens set refresh_until=now()-interval '1 second' where access_digest=repeat('4',64);
select is(public.overwatch_connector_exchange('refresh_token',repeat('5',64),null,repeat('6',64),repeat('7',64)),null::text,'expired refresh credential cannot be renewed');

select * from finish();
rollback;
