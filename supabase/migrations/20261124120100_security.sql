-- Phase 1: Row Level Security and privileges (SRS section 7).
-- Staff (role "authenticated") reach only their own restaurant's rows, even if
-- app code has a bug. Customers never use the anon key against the database:
-- they go through server routes that use the service role.

-- Helpers -----------------------------------------------------------------
-- SECURITY DEFINER so policies on staff can call them without recursing into
-- staff's own policies. Empty search_path: every name is schema-qualified.

create function public.current_restaurant_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select s.restaurant_id from public.staff s where s.user_id = auth.uid()
$$;

create function public.current_staff_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select s.role from public.staff s where s.user_id = auth.uid()
$$;

revoke all on function public.current_restaurant_id() from public, anon;
revoke all on function public.current_staff_role() from public, anon;
grant execute on function public.current_restaurant_id() to authenticated, service_role;
grant execute on function public.current_staff_role() to authenticated, service_role;

-- Enable RLS everywhere --------------------------------------------------------

alter table public.restaurants enable row level security;
alter table public.staff enable row level security;
alter table public.tables enable row level security;
alter table public.categories enable row level security;
alter table public.menu_items enable row level security;
alter table public.visits enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.messages enable row level security;
alter table public.service_requests enable row level security;

-- Privileges -------------------------------------------------------------------
-- Start from nothing, then grant exactly what the policies below need.

revoke all on
  public.restaurants, public.staff, public.tables, public.categories,
  public.menu_items, public.visits, public.orders, public.order_items,
  public.messages, public.service_requests
from public, anon, authenticated;

grant all on
  public.restaurants, public.staff, public.tables, public.categories,
  public.menu_items, public.visits, public.orders, public.order_items,
  public.messages, public.service_requests
to service_role;

-- No insert or delete on restaurants from the client.
grant select, update on public.restaurants to authenticated;
-- Staff accounts are managed by scripts (service role) only.
grant select on public.staff to authenticated;
-- Owner manages menu and tables.
grant select, insert, update, delete on public.tables, public.categories, public.menu_items
  to authenticated;
-- Counter and owner work the floor; rows are created by customer server routes.
grant select, update on public.visits, public.orders, public.service_requests to authenticated;
grant select on public.order_items to authenticated;
grant select, insert, update on public.messages to authenticated;

-- Policies -------------------------------------------------------------------
-- (select fn()) lets Postgres evaluate the helper once per statement.

-- restaurants: staff read their own; only the owner edits settings/branding.
create policy restaurants_select on public.restaurants
  for select to authenticated
  using (id = (select public.current_restaurant_id()));

create policy restaurants_update_owner on public.restaurants
  for update to authenticated
  using (id = (select public.current_restaurant_id())
         and (select public.current_staff_role()) = 'owner')
  with check (id = (select public.current_restaurant_id())
              and (select public.current_staff_role()) = 'owner');

-- staff: everyone reads their own row; the owner reads all staff of the restaurant.
create policy staff_select on public.staff
  for select to authenticated
  using (user_id = (select auth.uid())
         or (restaurant_id = (select public.current_restaurant_id())
             and (select public.current_staff_role()) = 'owner'));

-- tables, categories, menu_items: counter and owner read, owner writes.
create policy tables_select on public.tables
  for select to authenticated
  using (restaurant_id = (select public.current_restaurant_id()));
create policy tables_insert_owner on public.tables
  for insert to authenticated
  with check (restaurant_id = (select public.current_restaurant_id())
              and (select public.current_staff_role()) = 'owner');
create policy tables_update_owner on public.tables
  for update to authenticated
  using (restaurant_id = (select public.current_restaurant_id())
         and (select public.current_staff_role()) = 'owner')
  with check (restaurant_id = (select public.current_restaurant_id())
              and (select public.current_staff_role()) = 'owner');
create policy tables_delete_owner on public.tables
  for delete to authenticated
  using (restaurant_id = (select public.current_restaurant_id())
         and (select public.current_staff_role()) = 'owner');

create policy categories_select on public.categories
  for select to authenticated
  using (restaurant_id = (select public.current_restaurant_id()));
create policy categories_insert_owner on public.categories
  for insert to authenticated
  with check (restaurant_id = (select public.current_restaurant_id())
              and (select public.current_staff_role()) = 'owner');
create policy categories_update_owner on public.categories
  for update to authenticated
  using (restaurant_id = (select public.current_restaurant_id())
         and (select public.current_staff_role()) = 'owner')
  with check (restaurant_id = (select public.current_restaurant_id())
              and (select public.current_staff_role()) = 'owner');
create policy categories_delete_owner on public.categories
  for delete to authenticated
  using (restaurant_id = (select public.current_restaurant_id())
         and (select public.current_staff_role()) = 'owner');

create policy menu_items_select on public.menu_items
  for select to authenticated
  using (restaurant_id = (select public.current_restaurant_id()));
create policy menu_items_insert_owner on public.menu_items
  for insert to authenticated
  with check (restaurant_id = (select public.current_restaurant_id())
              and (select public.current_staff_role()) = 'owner');
create policy menu_items_update_owner on public.menu_items
  for update to authenticated
  using (restaurant_id = (select public.current_restaurant_id())
         and (select public.current_staff_role()) = 'owner')
  with check (restaurant_id = (select public.current_restaurant_id())
              and (select public.current_staff_role()) = 'owner');
create policy menu_items_delete_owner on public.menu_items
  for delete to authenticated
  using (restaurant_id = (select public.current_restaurant_id())
         and (select public.current_staff_role()) = 'owner');

-- visits, orders, service_requests: counter and owner read and update.
create policy visits_select on public.visits
  for select to authenticated
  using (restaurant_id = (select public.current_restaurant_id()));
create policy visits_update on public.visits
  for update to authenticated
  using (restaurant_id = (select public.current_restaurant_id()))
  with check (restaurant_id = (select public.current_restaurant_id()));

create policy orders_select on public.orders
  for select to authenticated
  using (restaurant_id = (select public.current_restaurant_id()));
create policy orders_update on public.orders
  for update to authenticated
  using (restaurant_id = (select public.current_restaurant_id()))
  with check (restaurant_id = (select public.current_restaurant_id()));

create policy service_requests_select on public.service_requests
  for select to authenticated
  using (restaurant_id = (select public.current_restaurant_id()));
create policy service_requests_update on public.service_requests
  for update to authenticated
  using (restaurant_id = (select public.current_restaurant_id()))
  with check (restaurant_id = (select public.current_restaurant_id()));

-- order_items: read only for staff.
create policy order_items_select on public.order_items
  for select to authenticated
  using (restaurant_id = (select public.current_restaurant_id()));

-- messages: counter and owner read, send (as "staff") and mark read.
create policy messages_select on public.messages
  for select to authenticated
  using (restaurant_id = (select public.current_restaurant_id()));
create policy messages_insert_staff on public.messages
  for insert to authenticated
  with check (restaurant_id = (select public.current_restaurant_id())
              and sender = 'staff');
create policy messages_update on public.messages
  for update to authenticated
  using (restaurant_id = (select public.current_restaurant_id()))
  with check (restaurant_id = (select public.current_restaurant_id()));
