begin;
select plan(13);
create function pg_temp.as_user(auth_id text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', auth_id, 'role', 'authenticated', 'aal', 'aal1')::text, true);
$$;
insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
 ('00000000-0000-0000-0000-000000000000','50000000-0000-0000-0000-000000000071','authenticated','authenticated','website-disp@example.invalid','',now(),'{}','{}',now(),now()),
 ('00000000-0000-0000-0000-000000000000','50000000-0000-0000-0000-000000000072','authenticated','authenticated','website-driver@example.invalid','',now(),'{}','{}',now(),now());
insert into public.users(id,auth_user_id,employee_id,full_name,email,role,access_role,permission_overrides,status,initials) values
 ('website-disp','50000000-0000-0000-0000-000000000071','WEB-DISP','Web Dispatch','website-disp@example.invalid','dispatcher','dispatcher','{}','active','WD'),
 ('website-driver','50000000-0000-0000-0000-000000000072','WEB-DRV','Web Driver','website-driver@example.invalid','driver','driver','{}','active','WV');
select ok((select requests_paused from public.website_availability_settings),'starts paused');
select ok(not has_table_privilege('anon','public.website_availability_settings','SELECT'),'anonymous cannot read');
select ok(not has_table_privilege('authenticated','public.website_availability_settings','INSERT'),'cannot create additional policy rows');
select ok(not has_table_privilege('authenticated','public.website_availability_settings','DELETE'),'cannot delete policy');
select ok(not has_column_privilege('authenticated','public.website_availability_settings','revision','UPDATE'),'cannot spoof revision');
set local role authenticated;
select pg_temp.as_user('50000000-0000-0000-0000-000000000071');
select is((select count(*) from public.website_availability_settings),1::bigint,'dispatcher reads settings');
select lives_ok($$update public.website_availability_settings set reserve_20=1, reserve_40=2, daily_capacity=5, blocked_dates=array['2027-02-01'::date] where id and revision=0$$,'dispatcher saves reservations and capacity');
select is((select revision from public.website_availability_settings),1,'revision increments');
select is((select updated_by_id from public.website_availability_settings),'website-disp','actor recorded');
select throws_ok($$update public.website_availability_settings set reserve_40=-1 where id$$,'23514',null,'reject negative reserve');
select pg_temp.as_user('50000000-0000-0000-0000-000000000072');
select is((select count(*) from public.website_availability_settings),0::bigint,'driver cannot read settings');
select is((with changed as (update public.website_availability_settings set requests_paused=false returning id) select count(*) from changed),0::bigint,'driver cannot alter policy');
reset role;
select ok((select requests_paused from public.website_availability_settings),'unauthorized update did not reopen requests');
select * from finish();
rollback;
