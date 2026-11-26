-- Phase 5B: Insights for the owner (SRS A-06).
--
-- Additive only, so the version already deployed keeps working:
--   * reference numbers for every bill (visit) and order, per restaurant,
--     assigned by a trigger and backfilled in time order;
--   * is_sample on visits and orders, set only by `npm run seed:history`;
--   * read-only functions that do every total in the database and return one
--     jsonb value each, so the API row limit can never cut a result short.
--
-- Definitions (SRS A-06):
--   Bill          all orders of one visit.
--   Sales         served orders only, from order_items price snapshots.
--   Business day  restaurant time zone, starting at business_day_start_hour;
--                 a bill and all its orders belong to the business date of
--                 the bill's FIRST order. Hour charts use each order's own
--                 local time.

-- Stop inserts while the backfill runs, so no order or visit is left without
-- a number (a customer placing an order waits a moment, then continues).
lock table public.orders, public.visits in share row exclusive mode;

-- 1. Reference numbers -------------------------------------------------------------

-- Last number handed out, per restaurant and kind. Only the trigger below
-- (SECURITY DEFINER) touches it. No client role has any privilege on it, so
-- it needs no policies; RLS is on anyway in case a grant is ever added.
create table public.reference_counters (
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  kind text not null check (kind in ('order', 'bill')),
  last_value integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (restaurant_id, kind)
);
alter table public.reference_counters enable row level security;
revoke all on public.reference_counters from public, anon, authenticated;
grant all on public.reference_counters to service_role;

alter table public.visits add column ref_no integer;
alter table public.orders add column ref_no integer;

-- Backfill in time order: bills by when the visit opened, orders by when they
-- were placed (id breaks ties).
update public.visits v
set ref_no = r.n
from (
  select x.id, row_number() over (partition by x.restaurant_id order by x.opened_at, x.created_at, x.id) as n
  from public.visits x
) r
where r.id = v.id;

update public.orders o
set ref_no = r.n
from (
  select x.id, row_number() over (partition by x.restaurant_id order by x.created_at, x.id) as n
  from public.orders x
) r
where r.id = o.id;

insert into public.reference_counters (restaurant_id, kind, last_value)
select r.id, k.kind,
       coalesce(case k.kind
                  when 'bill' then (select max(v.ref_no) from public.visits v where v.restaurant_id = r.id)
                  else (select max(o.ref_no) from public.orders o where o.restaurant_id = r.id)
                end, 0)
from public.restaurants r
cross join (values ('bill'), ('order')) as k (kind);

-- Next number for NEW.restaurant_id. The upsert locks that restaurant's
-- counter row until the inserting transaction ends, so orders placed at the
-- same moment queue up and each gets its own number. Always overwrites
-- ref_no: callers never choose it. A rolled-back insert gives its number back.
create function public.assign_ref_no()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_next integer;
begin
  insert into public.reference_counters as c (restaurant_id, kind, last_value)
  values (new.restaurant_id, tg_argv[0], 1)
  on conflict (restaurant_id, kind) do update set last_value = c.last_value + 1
  returning c.last_value into v_next;
  new.ref_no := v_next;
  return new;
end;
$$;

revoke all on function public.assign_ref_no() from public, anon, authenticated, service_role;

create trigger visits_assign_ref_no
  before insert on public.visits
  for each row execute function public.assign_ref_no('bill');

create trigger orders_assign_ref_no
  before insert on public.orders
  for each row execute function public.assign_ref_no('order');

alter table public.visits alter column ref_no set not null;
alter table public.orders alter column ref_no set not null;
alter table public.visits add constraint visits_restaurant_ref_no_key unique (restaurant_id, ref_no);
alter table public.orders add constraint orders_restaurant_ref_no_key unique (restaurant_id, ref_no);

-- 2. Sample data marker ------------------------------------------------------------
-- Set only by `npm run seed:history`; `--remove` deletes exactly these rows.
alter table public.visits add column is_sample boolean not null default false;
alter table public.orders add column is_sample boolean not null default false;

-- Date-range lookups for Insights.
create index orders_restaurant_created_at_idx on public.orders (restaurant_id, created_at);

-- 3. Insights functions ------------------------------------------------------------
-- All SECURITY INVOKER: RLS still limits every read to the caller's restaurant.
-- On top of that, insights_scope() refuses anyone who is not an owner and a
-- restaurant that switched Insights off. Every function calls it first.
-- Callable by authenticated only (never anon).

-- Business date of an instant: local time in the restaurant's zone, minus the
-- start hour. With start hour 5, 00:30 and 04:59 belong to the previous date.
create function public.insights_business_date(p_at timestamptz, p_time_zone text, p_start_hour integer)
returns date
language sql
stable
set search_path = ''
as $$
  select ((p_at at time zone p_time_zone) - make_interval(hours => p_start_hour))::date
$$;

-- The owner's restaurant and its Insights settings. Defaults mirror
-- src/lib/settings.ts (timezone "Asia/Karachi", start hour 5, enabled); an
-- invalid stored value falls back to its default, like parseSettings().
-- Errors: not_allowed (SQLSTATE 42501) for anyone but an owner,
-- insights_disabled, invalid_range, range_too_long (more than 5 years).
create function public.insights_scope(p_from date default null, p_to date default null)
returns table (restaurant_id uuid, time_zone text, start_hour integer)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
  v_settings jsonb;
  v_tz text := 'Asia/Karachi';
  v_hour integer := 5;
begin
  if public.current_staff_role() is distinct from 'owner' then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select r.id, r.settings into v_id, v_settings
  from public.restaurants r
  where r.id = public.current_restaurant_id();
  if v_id is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if jsonb_typeof(v_settings -> 'insights_enabled') = 'boolean'
     and not (v_settings ->> 'insights_enabled')::boolean then
    raise exception 'insights_disabled';
  end if;
  if jsonb_typeof(v_settings -> 'timezone') = 'string' then
    begin
      perform now() at time zone (v_settings ->> 'timezone');
      v_tz := v_settings ->> 'timezone';
    exception when others then
      null; -- unknown zone: keep the default
    end;
  end if;
  if jsonb_typeof(v_settings -> 'business_day_start_hour') = 'number'
     and (v_settings ->> 'business_day_start_hour') ~ '^[0-9]{1,2}$'
     and (v_settings ->> 'business_day_start_hour')::integer between 0 and 23 then
    v_hour := (v_settings ->> 'business_day_start_hour')::integer;
  end if;

  if p_from is not null or p_to is not null then
    if p_from is null or p_to is null or p_to < p_from then
      raise exception 'invalid_range';
    end if;
    if p_to - p_from > 1830 then
      raise exception 'range_too_long';
    end if;
  end if;

  restaurant_id := v_id;
  time_zone := v_tz;
  start_hour := v_hour;
  return next;
end;
$$;

-- One row per bill whose first order falls on a business date in
-- [p_from, p_to], with its totals by order status.
--   bill_status: open (table still seated), completed (closed, at least one
--   served order), cancelled (closed, nothing served).
create function public.insights_bill_rows(p_from date, p_to date)
returns table (
  visit_id uuid,
  ref_no integer,
  visit_status text,
  bill_status text,
  is_sample boolean,
  first_at timestamptz,
  business_date date,
  sales numeric,
  served_orders integer,
  served_items integer,
  total_orders integer,
  cancelled_orders integer,
  cancelled_value numeric,
  rejected_orders integer,
  rejected_value numeric,
  open_orders integer
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_scope record;
begin
  select * into v_scope from public.insights_scope(p_from, p_to);

  return query
  with candidates as (
    -- Index-friendly pre-filter with a day of margin each side; the exact
    -- business-date test is the WHERE at the end.
    select distinct o.visit_id
    from public.orders o
    where o.restaurant_id = v_scope.restaurant_id
      and o.created_at >= ((p_from - 1)::timestamp at time zone v_scope.time_zone)
      and o.created_at < ((p_to + 2)::timestamp at time zone v_scope.time_zone)
  ),
  per_order as (
    select o.id, o.visit_id, o.status, o.created_at,
           coalesce(sum(i.price_snapshot * i.quantity), 0) as value,
           coalesce(sum(i.quantity), 0) as qty
    from public.orders o
    join candidates c on c.visit_id = o.visit_id
    left join public.order_items i on i.order_id = o.id and i.restaurant_id = o.restaurant_id
    where o.restaurant_id = v_scope.restaurant_id
    group by o.id
  ),
  per_bill as (
    select p.visit_id,
           min(p.created_at) as first_at,
           coalesce(sum(p.value) filter (where p.status = 'served'), 0) as sales,
           (count(*) filter (where p.status = 'served'))::integer as served_orders,
           coalesce(sum(p.qty) filter (where p.status = 'served'), 0)::integer as served_items,
           count(*)::integer as total_orders,
           (count(*) filter (where p.status = 'cancelled'))::integer as cancelled_orders,
           coalesce(sum(p.value) filter (where p.status = 'cancelled'), 0) as cancelled_value,
           (count(*) filter (where p.status = 'rejected'))::integer as rejected_orders,
           coalesce(sum(p.value) filter (where p.status = 'rejected'), 0) as rejected_value,
           (count(*) filter (where p.status in ('pending', 'accepted')))::integer as open_orders
    from per_order p
    group by p.visit_id
  )
  select v.id,
         v.ref_no,
         v.status,
         case when v.status = 'open' then 'open'
              when b.served_orders > 0 then 'completed'
              else 'cancelled' end,
         v.is_sample,
         b.first_at,
         d.business_date,
         b.sales,
         b.served_orders,
         b.served_items,
         b.total_orders,
         b.cancelled_orders,
         b.cancelled_value,
         b.rejected_orders,
         b.rejected_value,
         b.open_orders
  from per_bill b
  join public.visits v on v.id = b.visit_id and v.restaurant_id = v_scope.restaurant_id
  cross join lateral (
    select public.insights_business_date(b.first_at, v_scope.time_zone, v_scope.start_hour) as business_date
  ) d
  where d.business_date between p_from and p_to;
end;
$$;

-- The bills list filters (shared by the list and the CSV download).
--   p_status    open | completed | cancelled | null (all)
--   p_item      item key from insights_report().items[].key, or null:
--               bills with at least one line of that item
--   p_ref_kind  bill | order | any, with p_ref_no: bill number, or a bill
--               that contains that order number
create function public.insights_filtered_bills(
  p_from date, p_to date, p_status text, p_item text, p_ref_kind text, p_ref_no integer
)
returns table (
  visit_id uuid,
  ref_no integer,
  visit_status text,
  bill_status text,
  is_sample boolean,
  first_at timestamptz,
  business_date date,
  sales numeric,
  served_orders integer,
  served_items integer,
  total_orders integer,
  cancelled_orders integer,
  cancelled_value numeric,
  rejected_orders integer,
  rejected_value numeric,
  open_orders integer
)
language sql
stable
security invoker
set search_path = ''
as $$
  select b.*
  from public.insights_bill_rows(p_from, p_to) b
  where (p_status is null or b.bill_status = p_status)
    and (p_ref_no is null
         or (coalesce(p_ref_kind, 'any') in ('bill', 'any') and b.ref_no = p_ref_no)
         or (coalesce(p_ref_kind, 'any') in ('order', 'any') and exists (
               select 1 from public.orders o where o.visit_id = b.visit_id and o.ref_no = p_ref_no)))
    and (p_item is null or exists (
           select 1
           from public.orders o
           join public.order_items i on i.order_id = o.id and i.restaurant_id = o.restaurant_id
           where o.visit_id = b.visit_id
             and coalesce(i.menu_item_id::text, 'gone:' || i.name_snapshot) = p_item))
$$;

-- Summary cards for one period.
create function public.insights_summary(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  perform public.insights_scope(p_from, p_to);
  select jsonb_build_object(
           'sales', coalesce(sum(b.sales), 0),
           'bills', count(*) filter (where b.served_orders > 0),
           'orders', coalesce(sum(b.served_orders), 0),
           'items', coalesce(sum(b.served_items), 0),
           'cancelled_orders', coalesce(sum(b.cancelled_orders), 0),
           'cancelled_value', coalesce(sum(b.cancelled_value), 0),
           'rejected_orders', coalesce(sum(b.rejected_orders), 0),
           'rejected_value', coalesce(sum(b.rejected_value), 0),
           'open_orders', coalesce(sum(b.open_orders), 0),
           'has_sample', coalesce(bool_or(b.is_sample), false)
         )
  into v_result
  from public.insights_bill_rows(p_from, p_to) b;
  return v_result;
end;
$$;

-- Charts and item lists for one period.
--   series    sales per day / week (Monday start) / month, empty buckets
--             included; start/end are clipped to the range
--   hours     served orders and sales per local hour of each order (0-23)
--   weekdays  per ISO weekday (1 = Monday) of the bill's business date:
--             sales, bills and how many such days the range has
--   items     every current menu item plus any sold item no longer on the
--             menu, with served quantity and sales (zero when unsold)
create function public.insights_report(p_from date, p_to date, p_group text)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_scope record;
  v_step interval;
  v_result jsonb;
begin
  select * into v_scope from public.insights_scope(p_from, p_to);
  if p_group is null or p_group not in ('day', 'week', 'month') then
    raise exception 'invalid_group';
  end if;
  v_step := ('1 ' || p_group)::interval;

  with b as materialized (
    select * from public.insights_bill_rows(p_from, p_to)
  ),
  served as materialized (
    select o.id, o.created_at
    from public.orders o
    join b on b.visit_id = o.visit_id
    where o.restaurant_id = v_scope.restaurant_id and o.status = 'served'
  ),
  lines as materialized (
    select i.order_id, i.menu_item_id, i.name_snapshot, i.quantity, i.price_snapshot * i.quantity as value
    from public.order_items i
    join served o on o.id = i.order_id
    where i.restaurant_id = v_scope.restaurant_id
  ),
  buckets as (
    select g::date as bucket
    from generate_series(
      case when p_group = 'day' then p_from::timestamp else date_trunc(p_group, p_from::timestamp) end,
      p_to::timestamp,
      v_step
    ) g
  ),
  series as (
    select k.bucket,
           greatest(k.bucket, p_from) as from_date,
           least((k.bucket + v_step - interval '1 day')::date, p_to) as to_date,
           coalesce(sum(b.sales), 0) as sales,
           count(b.visit_id) filter (where b.served_orders > 0) as bills,
           coalesce(sum(b.served_orders), 0) as orders
    from buckets k
    left join b on (case when p_group = 'day' then b.business_date
                         else date_trunc(p_group, b.business_date::timestamp)::date end) = k.bucket
    group by k.bucket
  ),
  order_values as (
    select o.id,
           extract(hour from o.created_at at time zone v_scope.time_zone)::integer as hour,
           coalesce((select sum(l.value) from lines l where l.order_id = o.id), 0) as value
    from served o
  ),
  hours as (
    select h as hour, count(ov.id) as orders, coalesce(sum(ov.value), 0) as sales
    from generate_series(0, 23) h
    left join order_values ov on ov.hour = h
    group by h
  ),
  day_counts as (
    select extract(isodow from d)::integer as dow, count(*) as days
    from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') d
    group by 1
  ),
  weekdays as (
    select w as dow,
           coalesce(max(dc.days), 0) as days,
           coalesce(sum(b.sales), 0) as sales,
           count(b.visit_id) filter (where b.served_orders > 0) as bills
    from generate_series(1, 7) w
    left join day_counts dc on dc.dow = w
    left join b on extract(isodow from b.business_date)::integer = w
    group by w
  ),
  sold as (
    select l.menu_item_id,
           case when l.menu_item_id is null then l.name_snapshot end as gone_name,
           max(l.name_snapshot) as snapshot_name,
           sum(l.quantity) as quantity,
           sum(l.value) as sales
    from lines l
    group by 1, 2
  ),
  menu as (
    select m.id, m.name
    from public.menu_items m
    where m.restaurant_id = v_scope.restaurant_id
  ),
  items as (
    select coalesce(m.id::text, 'gone:' || x.gone_name) as key,
           coalesce(m.name, x.snapshot_name) as name,
           coalesce(x.quantity, 0) as quantity,
           coalesce(x.sales, 0) as sales,
           m.id is not null as on_menu
    from menu m
    full join sold x on x.menu_item_id = m.id
  )
  select jsonb_build_object(
    'series', (select coalesce(jsonb_agg(jsonb_build_object(
                 'start', s.from_date, 'end', s.to_date, 'sales', s.sales, 'bills', s.bills, 'orders', s.orders
               ) order by s.bucket), '[]'::jsonb) from series s),
    'hours', (select coalesce(jsonb_agg(jsonb_build_object(
                'hour', h.hour, 'orders', h.orders, 'sales', h.sales
              ) order by h.hour), '[]'::jsonb) from hours h),
    'weekdays', (select coalesce(jsonb_agg(jsonb_build_object(
                   'dow', w.dow, 'days', w.days, 'sales', w.sales, 'bills', w.bills
                 ) order by w.dow), '[]'::jsonb) from weekdays w),
    'items', (select coalesce(jsonb_agg(jsonb_build_object(
                'key', i.key, 'name', i.name, 'quantity', i.quantity, 'sales', i.sales, 'on_menu', i.on_menu
              ) order by i.quantity desc, i.sales desc, i.name), '[]'::jsonb) from items i)
  )
  into v_result;
  return v_result;
end;
$$;

-- One page of the bills list, plus the totals of the whole filtered list.
--   p_sort  time_desc (default) | time_asc | amount_desc | amount_asc
create function public.insights_bills(
  p_from date, p_to date, p_status text, p_item text, p_ref_kind text, p_ref_no integer,
  p_sort text, p_page integer, p_page_size integer
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_size integer := least(greatest(coalesce(p_page_size, 20), 1), 100);
  v_page integer := greatest(coalesce(p_page, 1), 1);
  v_result jsonb;
begin
  perform public.insights_scope(p_from, p_to);

  with f as materialized (
    select *
    from public.insights_filtered_bills(p_from, p_to, p_status, p_item, p_ref_kind, p_ref_no)
  ),
  ranked as (
    select f.*,
           row_number() over (
             order by
               case when p_sort = 'amount_desc' then f.sales end desc nulls last,
               case when p_sort = 'amount_asc' then f.sales end asc nulls last,
               case when p_sort = 'time_asc' then f.first_at end asc nulls last,
               case when p_sort = 'time_asc' then f.ref_no end asc nulls last,
               f.first_at desc,
               f.ref_no desc
           ) as pos
    from f
  )
  select jsonb_build_object(
    'total', (select count(*) from f),
    'sales', (select coalesce(sum(f.sales), 0) from f),
    'items', (select coalesce(sum(f.served_items), 0) from f),
    'page', v_page,
    'page_size', v_size,
    'rows', (select coalesce(jsonb_agg(jsonb_build_object(
               'visit_id', r.visit_id,
               'ref_no', r.ref_no,
               'status', r.bill_status,
               'is_sample', r.is_sample,
               'first_at', r.first_at,
               'business_date', r.business_date,
               'sales', r.sales,
               'items', r.served_items,
               'orders', r.total_orders
             ) order by r.pos), '[]'::jsonb)
             from ranked r
             where r.pos > (v_page - 1) * v_size and r.pos <= v_page * v_size)
  )
  into v_result;
  return v_result;
end;
$$;

-- One bill with every order and line. NULL when the bill does not exist for
-- this owner (another restaurant's bill looks the same as a missing one).
create function public.insights_bill(p_visit_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_scope record;
  v_result jsonb;
begin
  select * into v_scope from public.insights_scope();

  select jsonb_build_object(
           'visit_id', v.id,
           'ref_no', v.ref_no,
           'visit_status', v.status,
           'is_sample', v.is_sample,
           'first_at', f.first_at,
           'business_date', public.insights_business_date(f.first_at, v_scope.time_zone, v_scope.start_hour),
           'orders', coalesce((
             select jsonb_agg(jsonb_build_object(
                      'id', o.id,
                      'ref_no', o.ref_no,
                      'created_at', o.created_at,
                      'status', o.status,
                      'items', coalesce((
                        select jsonb_agg(jsonb_build_object(
                                 'name', i.name_snapshot,
                                 'quantity', i.quantity,
                                 'unit_price', i.price_snapshot
                               ) order by i.created_at, i.id)
                        from public.order_items i
                        where i.order_id = o.id and i.restaurant_id = o.restaurant_id
                      ), '[]'::jsonb)
                    ) order by o.created_at, o.ref_no)
             from public.orders o
             where o.visit_id = v.id and o.restaurant_id = v.restaurant_id
           ), '[]'::jsonb)
         )
  into v_result
  from public.visits v
  cross join lateral (
    select min(o.created_at) as first_at
    from public.orders o
    where o.visit_id = v.id and o.restaurant_id = v.restaurant_id
  ) f
  where v.id = p_visit_id and v.restaurant_id = v_scope.restaurant_id;
  return v_result;
end;
$$;

-- Every line of every bill in the filtered list (the CSV download), oldest
-- first. Same filters as insights_bills(); no paging.
create function public.insights_export(
  p_from date, p_to date, p_status text, p_item text, p_ref_kind text, p_ref_no integer
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_scope record;
  v_result jsonb;
begin
  select * into v_scope from public.insights_scope(p_from, p_to);

  with f as materialized (
    select *
    from public.insights_filtered_bills(p_from, p_to, p_status, p_item, p_ref_kind, p_ref_no)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'bill_ref', f.ref_no,
           'order_ref', o.ref_no,
           'business_date', f.business_date,
           'order_time', to_char(o.created_at at time zone v_scope.time_zone, 'HH24:MI'),
           'item', i.name_snapshot,
           'quantity', i.quantity,
           'unit_price', i.price_snapshot,
           'line_total', i.price_snapshot * i.quantity,
           'order_status', o.status,
           'bill_status', f.bill_status
         ) order by f.first_at, f.ref_no, o.created_at, o.ref_no, i.created_at, i.id), '[]'::jsonb)
  into v_result
  from f
  join public.orders o on o.visit_id = f.visit_id and o.restaurant_id = v_scope.restaurant_id
  join public.order_items i on i.order_id = o.id and i.restaurant_id = o.restaurant_id;
  return v_result;
end;
$$;

-- Grants: owners call these through the staff session (authenticated); the
-- owner check is inside insights_scope(). Nothing for anon or service_role.
revoke all on function public.insights_business_date(timestamptz, text, integer) from public, anon, authenticated, service_role;
revoke all on function public.insights_scope(date, date) from public, anon, authenticated, service_role;
revoke all on function public.insights_bill_rows(date, date) from public, anon, authenticated, service_role;
revoke all on function public.insights_filtered_bills(date, date, text, text, text, integer) from public, anon, authenticated, service_role;
revoke all on function public.insights_summary(date, date) from public, anon, authenticated, service_role;
revoke all on function public.insights_report(date, date, text) from public, anon, authenticated, service_role;
revoke all on function public.insights_bills(date, date, text, text, text, integer, text, integer, integer) from public, anon, authenticated, service_role;
revoke all on function public.insights_bill(uuid) from public, anon, authenticated, service_role;
revoke all on function public.insights_export(date, date, text, text, text, integer) from public, anon, authenticated, service_role;

grant execute on function public.insights_business_date(timestamptz, text, integer) to authenticated;
grant execute on function public.insights_scope(date, date) to authenticated;
grant execute on function public.insights_bill_rows(date, date) to authenticated;
grant execute on function public.insights_filtered_bills(date, date, text, text, text, integer) to authenticated;
grant execute on function public.insights_summary(date, date) to authenticated;
grant execute on function public.insights_report(date, date, text) to authenticated;
grant execute on function public.insights_bills(date, date, text, text, text, integer, text, integer, integer) to authenticated;
grant execute on function public.insights_bill(uuid) to authenticated;
grant execute on function public.insights_export(date, date, text, text, text, integer) to authenticated;

notify pgrst, 'reload schema';
