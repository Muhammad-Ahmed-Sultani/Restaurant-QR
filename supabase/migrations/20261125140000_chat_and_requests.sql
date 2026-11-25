-- Phase 5: chat and service requests (SRS 8, C-10, C-11, K-07, K-08).
--
-- Rules enforced here:
--   * A customer message or waiter/bill request creates the table's visit
--     lazily, exactly like the first order (SRS 8).
--   * Nothing is ever added to a visit that is being closed or is closed. The
--     customer paths share place_order()'s lock (lock_open_visit below): a
--     message or request that arrives during a close waits, then goes into a
--     NEW visit. A trigger on messages and service_requests checks the same
--     thing for every other writer (staff replies, the service role), so a
--     staff reply to a closed visit is refused, also during a close.
--   * At most one open request of each type per visit (partial unique index);
--     a repeated tap returns the open request instead of a second one.

-- One open request of each type per visit --------------------------------------
create unique index service_requests_one_open_per_type
  on public.service_requests (visit_id, type)
  where status = 'open';

-- lock_open_visit ----------------------------------------------------------------
-- The table's open visit, locked FOR SHARE until the calling transaction ends,
-- or a new visit when there is none. close_visit() holds FOR UPDATE on the
-- visit, so while a close runs this waits; once the close commits, the row no
-- longer matches "status = 'open'" and a new visit is created. Two first
-- writers at once: the losing insert fails on visits_one_open_per_table and
-- the loop picks up (and locks) the winner's visit. Same logic place_order()
-- had inline since 20261125130000; it now calls this.
-- Internal: only the SECURITY DEFINER functions below call it.
create function public.lock_open_visit(p_table_id uuid, p_restaurant_id uuid)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_visit_id uuid;
begin
  for attempt in 1..3 loop
    select v.id into v_visit_id
    from public.visits v
    where v.table_id = p_table_id and v.status = 'open'
    for share;
    exit when v_visit_id is not null;
    begin
      insert into public.visits (restaurant_id, table_id)
      values (p_restaurant_id, p_table_id)
      returning id into v_visit_id;
      exit;
    exception when unique_violation then
      v_visit_id := null;
    end;
  end loop;
  if v_visit_id is null then
    raise exception 'visit_busy';
  end if;
  return v_visit_id;
end;
$$;

revoke all on function public.lock_open_visit(uuid, uuid) from public, anon, authenticated, service_role;

-- require_open_visit (trigger) -----------------------------------------------------
-- BEFORE INSERT on messages and service_requests. Locks the visit FOR SHARE
-- (waits for a close in progress) and refuses unless it is still open.
-- SECURITY INVOKER: a staff member only sees their own restaurant's visits.
-- A visit they cannot see is left to RLS and the foreign key, which reject
-- the row with their usual errors.
create function public.require_open_visit()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_status text;
begin
  select v.status into v_status
  from public.visits v
  where v.id = new.visit_id and v.restaurant_id = new.restaurant_id
  for share;
  if found and v_status <> 'open' then
    raise exception 'visit_not_open';
  end if;
  return new;
end;
$$;

revoke all on function public.require_open_visit() from public, anon, authenticated, service_role;

create trigger messages_require_open_visit
  before insert on public.messages
  for each row execute function public.require_open_visit();

create trigger service_requests_require_open_visit
  before insert on public.service_requests
  for each row execute function public.require_open_visit();

-- customer_send_message ------------------------------------------------------------
-- Called by the customer API (service role) after resolving the QR token.
-- Errors (SQLSTATE P0001): table_not_found, invalid_body (empty after
-- trimming, or over 500 characters), visit_busy.
-- Returns the new message row as jsonb.
create function public.customer_send_message(p_table_id uuid, p_body text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_restaurant_id uuid;
  v_visit_id uuid;
  v_body text := regexp_replace(coalesce(p_body, ''), '^\s+|\s+$', '', 'g');
  v_message public.messages%rowtype;
begin
  select t.restaurant_id into v_restaurant_id
  from public.tables t
  where t.id = p_table_id and t.is_active;
  if v_restaurant_id is null then
    raise exception 'table_not_found';
  end if;
  if char_length(v_body) not between 1 and 500 then
    raise exception 'invalid_body';
  end if;

  v_visit_id := public.lock_open_visit(p_table_id, v_restaurant_id);

  insert into public.messages (restaurant_id, visit_id, sender, body)
  values (v_restaurant_id, v_visit_id, 'customer', v_body)
  returning * into v_message;
  return to_jsonb(v_message);
end;
$$;

revoke all on function public.customer_send_message(uuid, text) from public, anon, authenticated;
grant execute on function public.customer_send_message(uuid, text) to service_role;

-- customer_request_service ---------------------------------------------------------
-- "Call Waiter" / "Request Bill" (C-11). Idempotent while a request is open:
-- many simultaneous taps create exactly one row (the partial unique index
-- decides; the losers read the winner's row).
-- Errors (SQLSTATE P0001): table_not_found, invalid_type, visit_busy, request_busy.
-- Returns the open request row as jsonb plus "created" (false = it already existed).
create function public.customer_request_service(p_table_id uuid, p_type text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_restaurant_id uuid;
  v_visit_id uuid;
  v_request public.service_requests%rowtype;
begin
  if p_type is null or p_type not in ('waiter', 'bill') then
    raise exception 'invalid_type';
  end if;
  select t.restaurant_id into v_restaurant_id
  from public.tables t
  where t.id = p_table_id and t.is_active;
  if v_restaurant_id is null then
    raise exception 'table_not_found';
  end if;

  v_visit_id := public.lock_open_visit(p_table_id, v_restaurant_id);

  -- Insert, or read the open one. The retry covers the rare case where the
  -- open request was marked seen between the conflict and the read.
  for attempt in 1..3 loop
    insert into public.service_requests (restaurant_id, visit_id, table_id, type)
    values (v_restaurant_id, v_visit_id, p_table_id, p_type)
    on conflict (visit_id, type) where status = 'open' do nothing
    returning * into v_request;
    if found then
      return to_jsonb(v_request) || jsonb_build_object('created', true);
    end if;
    select * into v_request
    from public.service_requests r
    where r.visit_id = v_visit_id and r.type = p_type and r.status = 'open';
    if found then
      return to_jsonb(v_request) || jsonb_build_object('created', false);
    end if;
  end loop;
  raise exception 'request_busy';
end;
$$;

revoke all on function public.customer_request_service(uuid, text) from public, anon, authenticated;
grant execute on function public.customer_request_service(uuid, text) to service_role;

-- place_order: same as 20261125130000, with the visit lookup moved into
-- lock_open_visit() so orders, messages and requests share one rule. ------------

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

  v_visit_id := public.lock_open_visit(p_table_id, v_restaurant_id);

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
