-- Upgrade an existing Phase 10 database before restarting consumers.
begin;

create or replace function public.reserve_conversion_api_daily_usage(
  p_api_key_id uuid,
  p_requested_conversions int
)
returns table(
  allowed boolean,
  limit_count int,
  remaining_count int,
  usage_date date
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_limit int;
  v_reserved int;
  v_usage_date date := (now() at time zone 'utc')::date;
begin
  if p_requested_conversions < 1 then
    raise exception 'Requested conversions must be positive.';
  end if;

  select daily_conversion_limit
  into v_limit
  from public.conversion_api_keys
  where id = p_api_key_id
    and is_active = true
    and (expires_at is null or expires_at > now());

  if v_limit is null then
    return query select false, 0, 0, v_usage_date;
    return;
  end if;

  insert into public.conversion_api_daily_usage (
    api_key_id,
    usage_date,
    conversions_reserved
  )
  values (p_api_key_id, v_usage_date, 0)
  on conflict on constraint conversion_api_daily_usage_pkey do nothing;

  select daily_usage.conversions_reserved
  into v_reserved
  from public.conversion_api_daily_usage as daily_usage
  where daily_usage.api_key_id = p_api_key_id
    and daily_usage.usage_date = v_usage_date
  for update;

  if v_reserved + p_requested_conversions > v_limit then
    return query select false, v_limit, greatest(v_limit - v_reserved, 0), v_usage_date;
    return;
  end if;

  update public.conversion_api_daily_usage as daily_usage
  set
    conversions_reserved = daily_usage.conversions_reserved + p_requested_conversions,
    updated_at = now()
  where daily_usage.api_key_id = p_api_key_id
    and daily_usage.usage_date = v_usage_date
  returning daily_usage.conversions_reserved into v_reserved;

  return query
  select true, v_limit, greatest(v_limit - v_reserved, 0), v_usage_date;
end;
$$;

revoke all on function public.reserve_conversion_api_daily_usage(uuid, int) from public;
revoke all on function public.reserve_conversion_api_daily_usage(uuid, int) from anon;
revoke all on function public.reserve_conversion_api_daily_usage(uuid, int) from authenticated;
grant execute on function public.reserve_conversion_api_daily_usage(uuid, int) to service_role;

create or replace function public.finish_conversion_attempt(p_job text, p_attempt int, p_files jsonb)
returns boolean language plpgsql set search_path = public as $$
begin
  if jsonb_typeof(p_files) is distinct from 'array' then return false; end if;
  if jsonb_array_length(p_files) = 0 then return false; end if;
  update conversion_platform_jobs set status='finished', updated_at=now(),
    error=null, worker_lease_expires_at=null
  where id=p_job and status='processing' and attempt_count=p_attempt and expires_at>now()
    and (worker_lease_expires_at is null or worker_lease_expires_at>now());
  if not found then return false; end if;
  insert into conversion_platform_files(id,job_id,role,file_name,mime_type,size_bytes,storage_path)
  select (f->>'id')::uuid,p_job,'output',f->>'fileName',f->>'mimeType',(f->>'size')::int,f->>'storagePath'
  from jsonb_array_elements(p_files) f;
  return true;
end;
$$;
revoke all on function public.finish_conversion_attempt(text,int,jsonb) from public, anon, authenticated;
grant execute on function public.finish_conversion_attempt(text,int,jsonb) to service_role;

create or replace function public.fail_worker_attempt(p_job text, p_attempt int)
returns boolean language plpgsql set search_path = public as $$
begin
  update conversion_platform_jobs
  set status='failed', updated_at=now(), worker_lease_expires_at=null,
      error='Conversion failed in the processing worker.'
  where id=p_job and status='processing' and attempt_count=p_attempt
    and worker_lease_expires_at>now() and expires_at>now();
  return found;
end;
$$;
revoke all on function public.fail_worker_attempt(text,int) from public, anon, authenticated;
grant execute on function public.fail_worker_attempt(text,int) to service_role;

commit;
