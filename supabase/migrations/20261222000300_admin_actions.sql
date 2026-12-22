begin;
-- Phase 13. Only the server can perform and audit management actions.
create table if not exists public.conversion_account_holds (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists public.conversion_admin_events (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null,
  action text not null check (action in ('hold','resume','revoke','cancel','retry')),
  target text not null,
  created_at timestamptz not null default now()
);
create index if not exists conversion_admin_events_recent on public.conversion_admin_events(created_at desc);
alter table public.conversion_account_holds enable row level security;
alter table public.conversion_admin_events enable row level security;
revoke all on public.conversion_account_holds, public.conversion_admin_events from public, anon, authenticated, service_role;
grant select on public.conversion_account_holds, public.conversion_admin_events to service_role;
grant select(user_id) on public.conversion_account_holds to authenticated;
drop policy if exists read_own_hold on public.conversion_account_holds;
create policy read_own_hold on public.conversion_account_holds for select to authenticated using (auth.uid()=user_id);

create or replace function public.manage_conversion_resource(p_actor uuid, p_action text, p_target text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_action='hold' then
    if p_actor=p_target::uuid then return false; end if;
    insert into public.conversion_account_holds(user_id) values(p_target::uuid) on conflict do nothing;
  elsif p_action='resume' then
    delete from public.conversion_account_holds where user_id=p_target::uuid;
  elsif p_action='revoke' then
    update public.conversion_api_keys set is_active=false, updated_at=now()
    where id=p_target::uuid and is_active;
  elsif p_action='retry' then
    update public.conversion_platform_jobs set status='queued', error=null, worker_lease_expires_at=null, updated_at=now()
    where id=p_target and status='failed' and error is distinct from 'Cancelled'
      and attempt_count<3 and expires_at>now();
  elsif p_action='cancel' then
    update public.conversion_platform_jobs set status='failed', error='Cancelled', worker_lease_expires_at=null, updated_at=now()
    where id=p_target and status in ('processing','queued') and expires_at>now();
  else
    return false;
  end if;
  if not found then return false; end if;
  insert into public.conversion_admin_events(actor_id,action,target) values(p_actor,p_action,p_target);
  return true;
end;
$$;
revoke all on function public.manage_conversion_resource(uuid,text,text) from public, anon, authenticated;
grant execute on function public.manage_conversion_resource(uuid,text,text) to service_role;
commit;
