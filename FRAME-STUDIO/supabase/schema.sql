-- Run once in Supabase: SQL Editor. FIRST replace YOUR-ADMIN-UUID (Authentication > Users) below.
create or replace function public.is_admin() returns boolean language sql stable
as $$ select auth.uid() = 'YOUR-ADMIN-UUID'::uuid $$;

create table if not exists submissions(id bigint generated always as identity primary key,
  kind text not null check(kind in('contact','feedback','request')),
  name text not null check(length(name)<=120), email text not null check(length(email)<=200),
  subject text not null default '' check(length(subject)<=200), message text not null check(length(message)<=5000),
  payload jsonb not null default '{}', status text not null default 'new' check(status in('new','read','archived')),
  created_at timestamptz not null default now());
create table if not exists content_blocks(id bigint generated always as identity primary key, key text unique not null check(length(key)<=100), value text not null default '' check(length(value)<=5000), updated_at timestamptz default now());
create table if not exists seo(id bigint generated always as identity primary key, path text unique not null check(length(path)<=100), title text check(length(title)<=120), description text check(length(description)<=300), noindex boolean not null default false);
create table if not exists settings(id bigint generated always as identity primary key, key text unique not null check(length(key)<=100), value text not null default '' check(length(value)<=2000));
create table if not exists media(id bigint generated always as identity primary key, path text unique not null, name text, size int, type text, url text not null, created_at timestamptz default now());
create table if not exists page_views(id bigint generated always as identity primary key, path text not null check(length(path)<=200), created_at timestamptz not null default now());
create index if not exists page_views_created on page_views(created_at);
create table if not exists activity_logs(id bigint generated always as identity primary key, action text not null, detail text, created_at timestamptz not null default now());

do $$ declare t text; begin
  foreach t in array array['submissions','content_blocks','seo','settings','media','page_views','activity_logs'] loop
    execute format('alter table %I enable row level security',t);
    execute format('drop policy if exists admin_all on %I',t);
    execute format('create policy admin_all on %I for all to authenticated using (public.is_admin()) with check (public.is_admin())',t);
  end loop; end $$;

-- Visitors: read public site content, and insert-only for forms and page views. Nothing else.
drop policy if exists public_read on content_blocks; create policy public_read on content_blocks for select to anon using (true);
drop policy if exists public_read on seo;            create policy public_read on seo for select to anon using (true);
drop policy if exists public_read on settings;      create policy public_read on settings for select to anon using (true);
drop policy if exists public_insert on submissions; create policy public_insert on submissions for insert to anon with check (status='new');
drop policy if exists public_insert on page_views;  create policy public_insert on page_views for insert to anon with check (true);

insert into storage.buckets(id,name,public) values('media','media',true) on conflict do nothing;
drop policy if exists media_admin_write on storage.objects;
create policy media_admin_write on storage.objects for all to authenticated
  using (bucket_id='media' and public.is_admin()) with check (bucket_id='media' and public.is_admin());
