create schema if not exists roll_call_metrics;
revoke all on schema roll_call_metrics from public, anon, authenticated;
grant usage on schema roll_call_metrics to anon;

create table roll_call_metrics.access (
  singleton boolean primary key default true check (singleton),
  token_sha256 bytea not null check (octet_length(token_sha256) = 32)
);
create table roll_call_metrics.display_customers (
  customer_id text primary key references public.customers(id) on delete cascade
);
alter table roll_call_metrics.access enable row level security;
alter table roll_call_metrics.display_customers enable row level security;
revoke all on all tables in schema roll_call_metrics from public,anon,authenticated;
insert into roll_call_metrics.display_customers(customer_id)
select c.id from public.customers c
where lower(btrim(c.name)) in (
  'a&a general contracting','scope contracting company','southwest specialty contractors'
) and c.deleted_at is null
on conflict do nothing;

-- The caller receives only the aggregate fields approved for the Overview.
create function roll_call_metrics.momentum(access_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare output jsonb;
begin
  if access_token is null or access_token !~ '^[a-f0-9]{64}$' or not exists (
    select 1 from roll_call_metrics.access a where a.token_sha256 = sha256(convert_to(access_token,'UTF8'))
  ) then
    raise exception using errcode = '42501', message = 'Invalid Roll Call metrics credential';
  end if;

  with dates as (
    select (now() at time zone 'America/Los_Angeles')::date as today,
      date_trunc('month',now() at time zone 'America/Los_Angeles')::date as month_start,
      date '2026-10-01' as report_start
  ), bounds as (
    select *, (month_start + interval '1 month')::date as next_month,
      greatest(report_start,month_start - interval '6 months')::date as chart_start,
      greatest(report_start,today - 89) as customer_start
    from dates
  ), deliveries as materialized (
    select (j.scheduled_for at time zone 'America/Los_Angeles')::date as service_date,j.customer_id,j.status
    from public.jobs j cross join bounds b
    where j.deleted_at is null and lower(j.service_type) = 'delivery'
      and j.status::text not in ('canceled','cancelled')
      and j.scheduled_for >= (b.report_start::timestamp at time zone 'America/Los_Angeles')
      and j.scheduled_for < ((b.today + 1)::timestamp at time zone 'America/Los_Angeles')
  ), completed as materialized (
    select * from deliveries where status::text = 'complete'
  ), chart as (
    select m.month::date as month,count(c.service_date)::int as completed
    from bounds b cross join lateral generate_series(b.chart_start::timestamp,(b.month_start - interval '1 month')::timestamp,interval '1 month') m(month)
    left join completed c on c.service_date >= m.month and c.service_date < (m.month + interval '1 month')
    group by m.month
  ), customers as (
    select c.name,count(*)::int as completed from completed d
    join roll_call_metrics.display_customers allowed on allowed.customer_id = d.customer_id
    join public.customers c on c.id = d.customer_id and c.deleted_at is null
    cross join bounds b
    where d.service_date >= b.customer_start
    group by c.id,c.name
    order by completed desc,c.name,c.id limit 5
  )
  select jsonb_build_object(
    'checkedAt',now(),'today',b.today,'reportStart',b.report_start,'currentMonth',b.month_start,
    'nextMonthAt',b.next_month::timestamp at time zone 'America/Los_Angeles',
    'customerStart',b.customer_start,
    'monthJobs',(select count(*)::int from deliveries d where d.service_date >= b.month_start),
    'monthCompleted',(select count(*)::int from completed d where d.service_date >= b.month_start),
    'totalCompleted',(select count(*)::int from completed),
    'months',coalesce((select jsonb_agg(to_jsonb(chart) order by month) from chart),'[]'::jsonb),
    'customers',coalesce((select jsonb_agg(to_jsonb(customers) order by completed desc,name) from customers),'[]'::jsonb)
  ) into output
  from bounds b;
  return output;
end;
$$;
revoke all on function roll_call_metrics.momentum(text) from public,anon,authenticated;
grant execute on function roll_call_metrics.momentum(text) to anon;

create function public.roll_call_momentum(access_token text)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select roll_call_metrics.momentum(access_token);
$$;
revoke all on function public.roll_call_momentum(text) from public,anon,authenticated;
grant execute on function public.roll_call_momentum(text) to anon;
