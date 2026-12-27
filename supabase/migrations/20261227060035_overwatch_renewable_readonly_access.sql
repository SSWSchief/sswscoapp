-- Preserve the existing read-only scope and owner checks. A renewable grant is
-- standard after explicit owner consent; rotating refresh credentials expire
-- after 30 days of inactivity and can be revoked at any time. Existing access
-- tokens remain valid and no dispatch or rental rows are changed.
create or replace function public.overwatch_connector_exchange(grant_kind text, presented text, verifier text, new_access text, new_refresh text)
returns text language plpgsql security definer set search_path = '' as $$
declare account uuid; granted text; refresh_deadline timestamptz;
begin
  if presented is null or new_access is null or new_refresh is null or presented !~ '^[a-f0-9]{64}$'
     or new_access !~ '^[a-f0-9]{64}$' or new_refresh !~ '^[a-f0-9]{64}$' then return null; end if;
  if grant_kind='authorization_code' then
    if verifier is null or verifier !~ '^[A-Za-z0-9._~-]{43,128}$' then return null; end if;
    select c.owner into account from overwatch_connector.codes c where c.digest=presented;
    if account is null then return null; end if;
    perform pg_advisory_xact_lock(hashtextextended(account::text,6106));
    delete from overwatch_connector.codes c where c.digest=presented
      and c.challenge=translate(encode(sha256(convert_to(verifier,'UTF8')),'base64'),'+/=','-_')
      and c.expires_at>now() returning c.owner,c.scopes into account,granted;
    refresh_deadline := now()+interval '30 days';
  elsif grant_kind='refresh_token' then
    select t.owner into account from overwatch_connector.tokens t where t.refresh_digest=presented;
    if account is null then return null; end if;
    perform pg_advisory_xact_lock(hashtextextended(account::text,6106));
    delete from overwatch_connector.tokens t where t.refresh_digest=presented and t.refresh_until>now()
      returning t.owner,t.scopes into account,granted;
    -- A successful rotation renews the 30-day inactivity window.
    refresh_deadline := now()+interval '30 days';
  else return null;
  end if;
  if account is null or granted not in ('overwatch.read','overwatch.read offline_access') or not overwatch_connector.allowed(account) then return null; end if;
  insert into overwatch_connector.tokens values (new_access,
    new_refresh, account,granted,
    now()+interval '1 hour',refresh_deadline);
  return granted;
end;
$$;

create or replace function public.overwatch_connector_read(token_digest text, dataset text, term text default '', row_limit integer default 25, row_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  limit_rows integer := least(greatest(coalesce(row_limit,25),1),100);
  skip_rows integer := least(greatest(coalesce(row_offset,0),0),100000);
  q text := lower(left(btrim(coalesce(term,'')),120));
  out_rows jsonb;
begin
  if not exists (select 1 from overwatch_connector.tokens t
    where t.access_digest=token_digest and t.access_until>now()
      and t.scopes in ('overwatch.read','overwatch.read offline_access') and overwatch_connector.allowed(t.owner)) then return null; end if;
  if dataset='check' then return jsonb_build_object('authorized',true); end if;
  case dataset
    when 'jobs','swaps' then
      select jsonb_agg(to_jsonb(r)) into out_rows from (
        select j.id,j.reference,c.name as customer,j.address,j.service_type,j.dumpster_size,
          j.assigned_dumpster_id,j.assigned_truck_id,j.scheduled_for,j.status,j.expected_pickup_at,
          j.swap_root_job_id,j.swap_outgoing_placement_id,j.archived_at,j.updated_at
        from public.jobs j left join public.customers c on c.id=j.customer_id
        where j.deleted_at is null
          and (dataset='jobs' or j.swap_root_job_id is not null or j.swap_outgoing_placement_id is not null or lower(j.service_type)='swap')
          and (q='' or lower(j.id)=q or lower(j.swap_root_job_id)=q or lower(j.swap_outgoing_placement_id)=q
            or strpos(lower(concat_ws(' ',j.reference,c.name,j.address,j.service_type,j.status::text)),q)>0)
        order by j.scheduled_for desc nulls last,j.id limit limit_rows + 1 offset skip_rows
      ) r;
    when 'rentals' then
      select jsonb_agg(to_jsonb(r)) into out_rows from (
        select p.id,c.name as customer,p.dumpster_id,d.code as dumpster_code,p.address,
          p.delivered_job_id,p.retrieved_job_id,p.delivered_at,p.retrieved_at,
          p.expected_pickup_at,p.pickup_status,p.pickup_job_id
        from public.container_placements p left join public.customers c on c.id=p.customer_id
        left join public.dumpsters d on d.id=p.dumpster_id
        where q='' or (q='open' and p.retrieved_at is null) or lower(p.id)=q or lower(p.delivered_job_id)=q
          or lower(p.retrieved_job_id)=q or strpos(lower(concat_ws(' ',c.name,d.code,p.address,p.pickup_status)),q)>0
        order by p.retrieved_at is null desc,p.delivered_at desc nulls last,p.id limit limit_rows + 1 offset skip_rows
      ) r;
    when 'dumpsters' then
      select jsonb_agg(to_jsonb(r)) into out_rows from (
        select d.id,d.code,d.size,d.type,d.status,d.current_location,d.current_job_id,c.name as customer
        from public.dumpsters d left join public.customers c on c.id=d.current_customer_id
        where d.deleted_at is null and (q='' or lower(d.id)=q or strpos(lower(concat_ws(' ',d.code,d.size,d.status::text,c.name,d.current_location)),q)>0)
        order by d.code,d.id limit limit_rows + 1 offset skip_rows
      ) r;
    when 'summary' then
      select jsonb_build_array(jsonb_build_object(
        'jobs',(select count(*) from public.jobs where deleted_at is null),
        'completed_jobs',(select count(*) from public.jobs where deleted_at is null and status::text='complete'),
        'open_placements',(select count(*) from public.container_placements where retrieved_at is null),
        'linked_swaps',(select count(*) from public.jobs where deleted_at is null and (swap_root_job_id is not null or swap_outgoing_placement_id is not null)),
        'dumpsters',(select count(*) from public.dumpsters where deleted_at is null),
        'as_of',now())) into out_rows;
    else return jsonb_build_object('error','Unknown read dataset.');
  end case;
  return jsonb_build_object('dataset',dataset,'limit',limit_rows,
    'next_offset',case when jsonb_array_length(out_rows)>limit_rows and skip_rows+limit_rows<=100000 then skip_rows+limit_rows end,
    'rows',coalesce(out_rows - limit_rows,'[]'::jsonb));
end;
$$;

