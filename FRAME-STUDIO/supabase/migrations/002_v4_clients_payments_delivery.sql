-- V4 migration: clients, projects, payments, private delivery. Safe to re-run. Run AFTER 001 (schema.sql).
create table if not exists clients(id uuid primary key default gen_random_uuid(), user_id uuid unique references auth.users(id) on delete set null,
  name text not null check(length(name)<=120), email text not null check(length(email)<=200), phone text check(length(phone)<=40), company text check(length(company)<=120),
  status text not null default 'active' check(status in('active','archived')), created_at timestamptz not null default now());
create unique index if not exists clients_email_key on clients(lower(email));
create table if not exists projects(id bigint generated always as identity primary key, client_id uuid not null references clients(id),
  title text not null check(length(title)<=160), category text check(length(category)<=80), description text check(length(description)<=5000),
  agreed_price numeric(12,2) not null default 0 check(agreed_price>=0),
  status text not null default 'new' check(status in('new','reviewing','quoted','approved','in_progress','review','completed','cancelled')),
  start_date date, due_date date, created_at timestamptz not null default now());
create index if not exists projects_client on projects(client_id);
create table if not exists payments(id bigint generated always as identity primary key, project_id bigint not null references projects(id),
  amount numeric(12,2) not null check(amount>0), method text not null check(method in('esewa','khalti','fonepay','bank')),
  reference text not null check(length(reference) between 3 and 80), paid_on date,
  status text not null default 'submitted' check(status in('submitted','under_verification','verified','rejected','refunded')),
  note text check(length(note)<=1000), verified_at timestamptz, created_at timestamptz not null default now());
create unique index if not exists payments_ref on payments(method, lower(reference));
create index if not exists payments_project on payments(project_id);
create table if not exists deliveries(id bigint generated always as identity primary key, project_id bigint not null references projects(id),
  file_path text unique not null, file_name text, size bigint, override boolean not null default false, revoked boolean not null default false,
  expires_at timestamptz, max_downloads int not null default 5 check(max_downloads between 1 and 100), created_at timestamptz not null default now());
create table if not exists download_logs(id bigint generated always as identity primary key, delivery_id bigint not null references deliveries(id) on delete cascade, user_id uuid, created_at timestamptz not null default now());

create or replace function public.paid_total(pid bigint) returns numeric language sql stable security definer set search_path=public
as $$ select coalesce(sum(amount),0) from payments where project_id=pid and status='verified' $$;
-- The single rule for releasing files: not revoked, not expired, under the download limit, and fully paid (verified payments) or admin override.
create or replace function public.delivery_ok(did bigint) returns boolean language sql stable security definer set search_path=public
as $$ select coalesce((select not d.revoked and (d.expires_at is null or d.expires_at>now())
  and (select count(*) from download_logs l where l.delivery_id=d.id)<d.max_downloads
  and (d.override or paid_total(d.project_id)>=p.agreed_price)
  from deliveries d join projects p on p.id=d.project_id where d.id=did),false) $$;
-- Links the signed-in user to the client record with the same (Supabase-confirmed) email.
create or replace function public.claim_client() returns uuid language plpgsql security definer set search_path=public
as $$ declare cid uuid; begin
  update clients set user_id=auth.uid() where user_id is null and status='active' and lower(email)=lower((select email from auth.users where id=auth.uid()));
  select id into cid from clients where user_id=auth.uid(); return cid; end $$;
revoke all on function public.claim_client(), public.delivery_ok(bigint), public.paid_total(bigint) from public, anon;
grant execute on function public.claim_client(), public.delivery_ok(bigint), public.paid_total(bigint) to authenticated;

do $$ declare t text; begin
  foreach t in array array['clients','projects','payments','deliveries','download_logs'] loop
    execute format('alter table %I enable row level security',t);
    execute format('drop policy if exists admin_all on %I',t);
    execute format('create policy admin_all on %I for all to authenticated using (public.is_admin()) with check (public.is_admin())',t);
  end loop; end $$;
drop policy if exists client_own on clients;      create policy client_own on clients for select to authenticated using (user_id=auth.uid());
drop policy if exists client_own on projects;     create policy client_own on projects for select to authenticated using (client_id in (select id from clients where user_id=auth.uid()));
drop policy if exists client_read on payments;    create policy client_read on payments for select to authenticated using (project_id in (select p.id from projects p join clients c on c.id=p.client_id where c.user_id=auth.uid()));
-- Clients may only SUBMIT a payment claim for their own project; they can never set it verified.
drop policy if exists client_submit on payments;  create policy client_submit on payments for insert to authenticated
  with check (status='submitted' and verified_at is null and note is null and project_id in (select p.id from projects p join clients c on c.id=p.client_id where c.user_id=auth.uid()));
drop policy if exists client_read on deliveries;  create policy client_read on deliveries for select to authenticated using (project_id in (select p.id from projects p join clients c on c.id=p.client_id where c.user_id=auth.uid()));
drop policy if exists client_log on download_logs; create policy client_log on download_logs for insert to authenticated
  with check (user_id=auth.uid() and delivery_id in (select d.id from deliveries d where d.project_id in (select p.id from projects p join clients c on c.id=p.client_id where c.user_id=auth.uid()) and public.delivery_ok(d.id)));
drop policy if exists client_read on download_logs; create policy client_read on download_logs for select to authenticated using (user_id=auth.uid());

-- Private bucket. Storage enforces the same rule, so even a buggy API cannot sign an unpaid file.
insert into storage.buckets(id,name,public) values('deliveries','deliveries',false) on conflict do nothing;
drop policy if exists deliveries_admin on storage.objects; create policy deliveries_admin on storage.objects for all to authenticated
  using (bucket_id='deliveries' and public.is_admin()) with check (bucket_id='deliveries' and public.is_admin());
drop policy if exists deliveries_client on storage.objects; create policy deliveries_client on storage.objects for select to authenticated
  using (bucket_id='deliveries' and exists(select 1 from deliveries d join projects p on p.id=d.project_id join clients c on c.id=p.client_id
    where d.file_path=storage.objects.name and c.user_id=auth.uid() and public.delivery_ok(d.id)));
