begin;
create table if not exists public.test_billing (
  user_id uuid primary key references auth.users(id) on delete cascade,
  customer text unique not null,
  active boolean not null default false
);
alter table public.test_billing enable row level security;
revoke all on public.test_billing from anon, authenticated;
grant select(active,user_id) on public.test_billing to authenticated;
drop policy if exists read_own_plan on public.test_billing;
create policy read_own_plan on public.test_billing for select to authenticated using (auth.uid()=user_id);
commit;
