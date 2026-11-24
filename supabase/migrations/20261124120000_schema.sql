-- Phase 1: all tables from SRS section 7.
-- Conventions: uuid ids, created_at timestamptz, money numeric(10,2),
-- enums as text + CHECK, every business table has restaurant_id (NOT NULL, indexed).
--
-- Child tables reference their parents with composite foreign keys
-- (parent_id, restaurant_id) so a row can never point at another restaurant's
-- data, even from server code that uses the service role and bypasses RLS.
-- Deleting a restaurant cascades to everything it owns.

create table public.restaurants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  logo_url text,
  primary_color text,
  currency_symbol text not null,
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.staff (
  user_id uuid primary key references auth.users (id) on delete cascade,
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  role text not null check (role in ('owner', 'counter')),
  display_name text not null,
  created_at timestamptz not null default now()
);
create index staff_restaurant_id_idx on public.staff (restaurant_id);

create table public.tables (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  label text not null,
  qr_token text not null unique check (char_length(qr_token) >= 12),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  -- Leading restaurant_id: this unique index is also the restaurant_id index.
  constraint tables_restaurant_label_key unique (restaurant_id, label),
  constraint tables_id_restaurant_key unique (id, restaurant_id)
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  name text not null,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint categories_id_restaurant_key unique (id, restaurant_id)
);
create index categories_restaurant_id_idx on public.categories (restaurant_id);

create table public.menu_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  category_id uuid not null,
  name text not null,
  description text,
  price numeric(10, 2) not null check (price >= 0),
  image_url text,
  is_available boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  constraint menu_items_id_restaurant_key unique (id, restaurant_id),
  -- No action: a category that still has items cannot be deleted (hide it instead).
  constraint menu_items_category_fkey foreign key (category_id, restaurant_id)
    references public.categories (id, restaurant_id)
);
create index menu_items_restaurant_id_idx on public.menu_items (restaurant_id);
create index menu_items_category_id_idx on public.menu_items (category_id);

create table public.visits (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  table_id uuid not null,
  status text not null default 'open' check (status in ('open', 'closed')),
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint visits_id_restaurant_key unique (id, restaurant_id),
  -- No action: a table with history cannot be deleted (deactivate it instead).
  constraint visits_table_fkey foreign key (table_id, restaurant_id)
    references public.tables (id, restaurant_id)
);
create index visits_restaurant_id_idx on public.visits (restaurant_id);
-- Only one open visit per table (SRS section 8).
create unique index visits_one_open_per_table on public.visits (table_id)
  where status = 'open';

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  visit_id uuid not null,
  table_id uuid not null,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'served', 'rejected', 'cancelled')),
  note text check (char_length(note) <= 300),
  total numeric(10, 2) not null default 0 check (total >= 0),
  accepted_at timestamptz,
  ready_at timestamptz,
  served_at timestamptz,
  cancelled_by text check (cancelled_by in ('customer', 'staff')),
  created_at timestamptz not null default now(),
  constraint orders_id_restaurant_key unique (id, restaurant_id),
  constraint orders_visit_fkey foreign key (visit_id, restaurant_id)
    references public.visits (id, restaurant_id),
  constraint orders_table_fkey foreign key (table_id, restaurant_id)
    references public.tables (id, restaurant_id)
);
create index orders_restaurant_id_idx on public.orders (restaurant_id);
create index orders_visit_id_idx on public.orders (visit_id);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  order_id uuid not null,
  menu_item_id uuid,
  name_snapshot text not null,
  price_snapshot numeric(10, 2) not null check (price_snapshot >= 0),
  quantity integer not null check (quantity > 0),
  created_at timestamptz not null default now(),
  constraint order_items_order_fkey foreign key (order_id, restaurant_id)
    references public.orders (id, restaurant_id) on delete cascade,
  -- Deleting a menu item keeps past order lines (the snapshots stay correct);
  -- only menu_item_id is cleared.
  constraint order_items_menu_item_fkey foreign key (menu_item_id, restaurant_id)
    references public.menu_items (id, restaurant_id) on delete set null (menu_item_id)
);
create index order_items_restaurant_id_idx on public.order_items (restaurant_id);
create index order_items_order_id_idx on public.order_items (order_id);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  visit_id uuid not null,
  sender text not null check (sender in ('customer', 'staff')),
  body text not null check (char_length(body) between 1 and 500),
  read_by_staff_at timestamptz,
  read_by_customer_at timestamptz,
  created_at timestamptz not null default now(),
  constraint messages_visit_fkey foreign key (visit_id, restaurant_id)
    references public.visits (id, restaurant_id)
);
create index messages_restaurant_id_idx on public.messages (restaurant_id);
create index messages_visit_id_idx on public.messages (visit_id);

create table public.service_requests (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  visit_id uuid not null,
  table_id uuid not null,
  type text not null check (type in ('waiter', 'bill')),
  status text not null default 'open' check (status in ('open', 'seen')),
  seen_at timestamptz,
  created_at timestamptz not null default now(),
  constraint service_requests_visit_fkey foreign key (visit_id, restaurant_id)
    references public.visits (id, restaurant_id),
  constraint service_requests_table_fkey foreign key (table_id, restaurant_id)
    references public.tables (id, restaurant_id)
);
create index service_requests_restaurant_id_idx on public.service_requests (restaurant_id);
create index service_requests_visit_id_idx on public.service_requests (visit_id);
