-- Additive website policy only. Never writes jobs, containers, placements or invoices.
create table public.website_availability_settings (
  id boolean primary key default true check (id),
  requests_paused boolean not null default true,
  allow_20 boolean not null default true,
  allow_40 boolean not null default true,
  reserve_20 integer not null default 0 check (reserve_20 between 0 and 1000),
  reserve_40 integer not null default 0 check (reserve_40 between 0 and 1000),
  daily_capacity integer not null default 0 check (daily_capacity between 0 and 100),
  lead_days integer not null default 1 check (lead_days between 0 and 90),
  blocked_dates date[] not null default '{}' check (
    cardinality(blocked_dates) <= 366 and array_position(blocked_dates, null) is null
    and '0001-01-01'::date <= all(blocked_dates) and '9999-12-31'::date >= all(blocked_dates)
  ),
  revision integer not null default 0 check (revision >= 0),
  updated_at timestamptz not null default now(),
  updated_by_id text
);
insert into public.website_availability_settings (id) values (true);
alter table public.website_availability_settings enable row level security;
revoke all on public.website_availability_settings from public, anon, authenticated;
grant select on public.website_availability_settings to authenticated;
grant update (requests_paused, allow_20, allow_40, reserve_20, reserve_40, daily_capacity, lead_days, blocked_dates)
  on public.website_availability_settings to authenticated;
create policy website_availability_dispatch_read on public.website_availability_settings
  for select to authenticated using (
    auth.uid() is not null and public.has_permission('jobs') is true and public.has_permission('dumpsters') is true
  );
create policy website_availability_dispatch_update on public.website_availability_settings
  for update to authenticated
  using (auth.uid() is not null and public.has_permission('jobs') is true and public.has_permission('dumpsters') is true)
  with check (auth.uid() is not null and public.has_permission('jobs') is true and public.has_permission('dumpsters') is true);

create function public.stamp_website_availability_settings() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  new.revision := old.revision + 1;
  new.updated_at := clock_timestamp();
  new.updated_by_id := public.current_app_user_id();
  return new;
end;
$$;
revoke all on function public.stamp_website_availability_settings() from public, anon, authenticated;
create trigger stamp_website_availability_settings before update on public.website_availability_settings
  for each row execute function public.stamp_website_availability_settings();
