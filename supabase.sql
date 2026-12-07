-- Chạy toàn bộ SQL này trong Supabase Dashboard > SQL Editor.
-- Tạo bảng metadata. File thật được lưu trong Storage bucket riêng tư.

create table if not exists public.records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text,
  content text,
  file_path text,
  file_name text,
  file_type text,
  file_size bigint,
  created_at timestamptz not null default now(),
  constraint records_has_content check (
    coalesce(length(trim(title)), 0) > 0
    or coalesce(length(trim(content)), 0) > 0
    or file_path is not null
  )
);

create index if not exists records_user_created_idx
on public.records (user_id, created_at desc);

alter table public.records enable row level security;

drop policy if exists "Users can read their own records" on public.records;
create policy "Users can read their own records"
on public.records for select to authenticated
using (auth.uid() = user_id);

drop policy if exists "Users can insert their own records" on public.records;
create policy "Users can insert their own records"
on public.records for insert to authenticated
with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own records" on public.records;
create policy "Users can delete their own records"
on public.records for delete to authenticated
using (auth.uid() = user_id);

-- Không cần policy UPDATE vì giao diện hiện tại không sửa bản ghi.
-- Tạo bucket private. Không bật Public bucket.
insert into storage.buckets (id, name, public)
values ('user-files', 'user-files', false)
on conflict (id) do update set public = false;

drop policy if exists "Users can upload to own folder" on storage.objects;
create policy "Users can upload to own folder"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'user-files'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "Users can read files in own folder" on storage.objects;
create policy "Users can read files in own folder"
on storage.objects for select to authenticated
using (
  bucket_id = 'user-files'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "Users can delete files in own folder" on storage.objects;
create policy "Users can delete files in own folder"
on storage.objects for delete to authenticated
using (
  bucket_id = 'user-files'
  and (storage.foldername(name))[1] = auth.uid()::text
);
