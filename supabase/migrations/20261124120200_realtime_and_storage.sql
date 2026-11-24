-- Phase 1: Realtime publication and the menu-images storage bucket.

-- Counter dashboard listens to these with postgres_changes (RLS still applies).
alter publication supabase_realtime
  add table public.orders, public.messages, public.service_requests, public.visits;

-- Public-read bucket, one folder per restaurant: menu-images/{restaurant_id}/...
insert into storage.buckets (id, name, public)
values ('menu-images', 'menu-images', true)
on conflict (id) do update set public = true;

-- Only an owner writes, and only inside the folder named after their restaurant.
-- Reads need no policy because the bucket is public; the select policy below
-- lets the owner overwrite (upsert) their own files.
create policy menu_images_owner_select on storage.objects
  for select to authenticated
  using (bucket_id = 'menu-images'
         and (storage.foldername(name))[1] = (select public.current_restaurant_id())::text
         and (select public.current_staff_role()) = 'owner');

create policy menu_images_owner_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'menu-images'
              and (storage.foldername(name))[1] = (select public.current_restaurant_id())::text
              and (select public.current_staff_role()) = 'owner');

create policy menu_images_owner_update on storage.objects
  for update to authenticated
  using (bucket_id = 'menu-images'
         and (storage.foldername(name))[1] = (select public.current_restaurant_id())::text
         and (select public.current_staff_role()) = 'owner')
  with check (bucket_id = 'menu-images'
              and (storage.foldername(name))[1] = (select public.current_restaurant_id())::text
              and (select public.current_staff_role()) = 'owner');

create policy menu_images_owner_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'menu-images'
         and (storage.foldername(name))[1] = (select public.current_restaurant_id())::text
         and (select public.current_staff_role()) = 'owner');
