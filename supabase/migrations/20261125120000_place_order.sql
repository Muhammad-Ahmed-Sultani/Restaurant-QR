-- Phase 3: place_order(), the only way a customer order is written (SRS 8, 9, C-06).
--
-- Called by the customer API (service role) after it has resolved the QR token
-- to a table. Everything happens in one transaction:
--   * validates the requested lines (shape, 1..50 lines, quantity 1..50);
--   * reads name and price from menu_items, limited to the table's restaurant,
--     available items and active categories; any other item rejects the order;
--   * finds the table's open visit or creates it (lazily, on the first order);
--   * inserts the order and its lines with name/price snapshots and a total
--     computed here, so the client can never influence prices.
--
-- Errors (SQLSTATE P0001, read by the API through the message):
--   table_not_found    table missing or inactive
--   empty_order        no lines
--   too_many_lines     more than 50 lines
--   invalid_items      malformed line (bad id, quantity not 1..50)
--   items_unavailable  DETAIL is a JSON array of the rejected menu_item_ids
--   note_too_long      note over 300 characters

create function public.place_order(p_table_id uuid, p_note text, p_items jsonb)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_restaurant_id uuid;
  v_visit_id uuid;
  v_order_id uuid;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_total numeric(10, 2);
  v_rejected jsonb;
begin
  select t.restaurant_id into v_restaurant_id
  from public.tables t
  where t.id = p_table_id and t.is_active;
  if v_restaurant_id is null then
    raise exception 'table_not_found';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'empty_order';
  end if;
  if jsonb_array_length(p_items) > 50 then
    raise exception 'too_many_lines';
  end if;
  if exists (
    select 1
    from jsonb_array_elements(p_items) e
    where jsonb_typeof(e) <> 'object'
       or coalesce(e ->> 'menu_item_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or case
            when coalesce(e ->> 'quantity', '') ~ '^[0-9]{1,2}$'
              then (e ->> 'quantity')::int not between 1 and 50
            else true
          end
  ) then
    raise exception 'invalid_items';
  end if;
  if char_length(v_note) > 300 then
    raise exception 'note_too_long';
  end if;

  -- Every requested item must be orderable at this table's restaurant.
  select coalesce(jsonb_agg(r.menu_item_id), '[]'::jsonb) into v_rejected
  from (
    select distinct (e ->> 'menu_item_id')::uuid as menu_item_id
    from jsonb_array_elements(p_items) e
  ) r
  where not exists (
    select 1
    from public.menu_items m
    join public.categories c on c.id = m.category_id and c.restaurant_id = m.restaurant_id
    where m.id = r.menu_item_id
      and m.restaurant_id = v_restaurant_id
      and m.is_available
      and c.is_active
  );
  if jsonb_array_length(v_rejected) > 0 then
    raise exception 'items_unavailable' using detail = v_rejected::text;
  end if;

  -- Total from database prices only (duplicate lines for one item are merged).
  select coalesce(sum(m.price * l.quantity), 0) into v_total
  from (
    select (e ->> 'menu_item_id')::uuid as menu_item_id, sum((e ->> 'quantity')::int) as quantity
    from jsonb_array_elements(p_items) e
    group by 1
  ) l
  join public.menu_items m on m.id = l.menu_item_id and m.restaurant_id = v_restaurant_id;

  -- Open visit, created lazily. Two simultaneous first orders: the second insert
  -- waits on the partial unique index, fails, and then reads the winner's visit.
  select v.id into v_visit_id
  from public.visits v
  where v.table_id = p_table_id and v.status = 'open';
  if v_visit_id is null then
    begin
      insert into public.visits (restaurant_id, table_id)
      values (v_restaurant_id, p_table_id)
      returning id into v_visit_id;
    exception when unique_violation then
      select v.id into v_visit_id
      from public.visits v
      where v.table_id = p_table_id and v.status = 'open';
    end;
  end if;

  insert into public.orders (restaurant_id, visit_id, table_id, note, total)
  values (v_restaurant_id, v_visit_id, p_table_id, v_note, v_total)
  returning id into v_order_id;

  insert into public.order_items
    (restaurant_id, order_id, menu_item_id, name_snapshot, price_snapshot, quantity)
  select v_restaurant_id, v_order_id, m.id, m.name, m.price, l.quantity
  from (
    select (e ->> 'menu_item_id')::uuid as menu_item_id, sum((e ->> 'quantity')::int)::int as quantity
    from jsonb_array_elements(p_items) e
    group by 1
  ) l
  join public.menu_items m on m.id = l.menu_item_id and m.restaurant_id = v_restaurant_id
  order by m.sort_order, m.name;

  return v_order_id;
end;
$$;

-- Only server code (service role) may place orders. Supabase grants EXECUTE on
-- new public functions to anon and authenticated by default, so revoke them.
revoke all on function public.place_order(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.place_order(uuid, text, jsonb) to service_role;
