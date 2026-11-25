-- Phase 4: close_visit() for the counter "Close table" button (SRS 8, K-06),
-- and a fix for a race between place_order() and closing a visit.
--
-- The race (before this migration): place_order() read the open visit without
-- a lock. If close_visit() locked the visit, found no unserved orders and was
-- about to commit, a concurrent place_order() could still attach a new pending
-- order to that visit (the foreign key check only waits, it does not re-check
-- the status). The order then sat in a closed visit, invisible to the customer.
--
-- The fix: place_order() now takes a FOR SHARE lock on the open visit row.
--   * close_visit() holds FOR UPDATE, so place_order() waits; after the close
--     commits, Postgres re-checks "status = 'open'", finds no row, and the order
--     goes into a NEW visit.
--   * If place_order() got the share lock first, close_visit() waits for it,
--     then sees the new pending order and refuses (or cancels it if confirmed).
--   * Several orders for the same visit can still run in parallel (share locks
--     do not conflict with each other).

-- close_visit ------------------------------------------------------------------
-- SECURITY INVOKER: runs with the caller's rights, so RLS decides which visits
-- and orders are visible. Staff of another restaurant get visit_not_found.
--
-- Errors (SQLSTATE P0001, read by the server action through the message):
--   visit_not_found  no such visit for this user
--   visit_not_open   already closed (for example by another screen)
--   open_orders      pending/accepted orders exist and p_cancel_open is false;
--                    DETAIL is a JSON array of {id, status}
-- Returns {visit_id, table_id, cancelled}: cancelled = orders cancelled now.

create function public.close_visit(p_visit_id uuid, p_cancel_open boolean default false)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_visit public.visits%rowtype;
  v_open jsonb;
  v_cancelled integer := 0;
begin
  select * into v_visit
  from public.visits v
  where v.id = p_visit_id
  for update;
  if not found then
    raise exception 'visit_not_found';
  end if;
  if v_visit.status <> 'open' then
    raise exception 'visit_not_open';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'status', o.status) order by o.created_at), '[]'::jsonb)
  into v_open
  from public.orders o
  where o.visit_id = v_visit.id
    and o.restaurant_id = v_visit.restaurant_id
    and o.status in ('pending', 'accepted');

  if jsonb_array_length(v_open) > 0 then
    if not coalesce(p_cancel_open, false) then
      raise exception 'open_orders' using detail = v_open::text;
    end if;
    update public.orders o
    set status = 'cancelled', cancelled_by = 'staff'
    where o.visit_id = v_visit.id
      and o.restaurant_id = v_visit.restaurant_id
      and o.status in ('pending', 'accepted');
    get diagnostics v_cancelled = row_count;
  end if;

  update public.visits v
  set status = 'closed', closed_at = now()
  where v.id = v_visit.id;

  return jsonb_build_object('visit_id', v_visit.id, 'table_id', v_visit.table_id, 'cancelled', v_cancelled);
end;
$$;

-- Staff only. Supabase grants EXECUTE on new public functions to anon and
-- authenticated by default, so start from nothing.
revoke all on function public.close_visit(uuid, boolean) from public, anon, authenticated;
grant execute on function public.close_visit(uuid, boolean) to authenticated, service_role;

-- place_order: same as 20261125120000 except the visit lookup -------------------

create or replace function public.place_order(p_table_id uuid, p_note text, p_items jsonb)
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

  select coalesce(sum(m.price * l.quantity), 0) into v_total
  from (
    select (e ->> 'menu_item_id')::uuid as menu_item_id, sum((e ->> 'quantity')::int) as quantity
    from jsonb_array_elements(p_items) e
    group by 1
  ) l
  join public.menu_items m on m.id = l.menu_item_id and m.restaurant_id = v_restaurant_id;

  -- Open visit, locked FOR SHARE until this transaction ends so close_visit()
  -- cannot close it underneath the new order (see the header). If a close is
  -- in progress we wait; once it commits the row no longer matches and a new
  -- visit is created. Two simultaneous first orders: the losing insert fails on
  -- the partial unique index and the loop picks up (and locks) the winner's visit.
  for attempt in 1..3 loop
    select v.id into v_visit_id
    from public.visits v
    where v.table_id = p_table_id and v.status = 'open'
    for share;
    exit when v_visit_id is not null;
    begin
      insert into public.visits (restaurant_id, table_id)
      values (v_restaurant_id, p_table_id)
      returning id into v_visit_id;
      exit;
    exception when unique_violation then
      v_visit_id := null;
    end;
  end loop;
  if v_visit_id is null then
    raise exception 'visit_busy';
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

revoke all on function public.place_order(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.place_order(uuid, text, jsonb) to service_role;
