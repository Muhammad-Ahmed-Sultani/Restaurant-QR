-- Phase 5B follow-up: insights_report() was slow on long ranges (about 2.5 s
-- for 90 days of sample data). The hour chart summed each served order's
-- lines with a lookup per order over an unindexed CTE (orders x lines).
-- It now groups the lines once with a join. Same signature, same result,
-- same grants (CREATE OR REPLACE keeps them).

create or replace function public.insights_report(p_from date, p_to date, p_group text)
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
           coalesce(sum(l.value), 0) as value
    from served o
    left join lines l on l.order_id = o.id
    group by o.id, o.created_at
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

notify pgrst, 'reload schema';
