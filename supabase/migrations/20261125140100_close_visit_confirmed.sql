-- Phase 5: Close table cancels only the orders the staff member confirmed (SRS 8).
--
-- The problem with close_visit(uuid, boolean): "cancel and close" cancelled
-- every pending/accepted order of the visit, including an order that arrived
-- after the confirmation dialog opened. Staff never saw that order.
--
-- Now the caller passes the ids of the orders shown in the dialog. Only those
-- are cancelled. If any other pending/accepted order exists, the close is
-- refused with the full current list, and the dialog asks again.
-- Closing also marks the visit's open waiter/bill requests as seen.

drop function public.close_visit(uuid, boolean);

-- SECURITY INVOKER: RLS decides which visits, orders and requests are visible
-- and writable. Staff of another restaurant get visit_not_found.
--
-- Errors (SQLSTATE P0001):
--   visit_not_found  no such visit for this user
--   visit_not_open   already closed (for example by another screen)
--   open_orders      a pending/accepted order is not in p_cancel_order_ids;
--                    DETAIL is a JSON array of every pending/accepted order:
--                    {id, status, total, summary}
-- Returns {visit_id, table_id, cancelled, requests_seen}.
create function public.close_visit(p_visit_id uuid, p_cancel_order_ids uuid[] default '{}')
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_visit public.visits%rowtype;
  v_confirmed uuid[] := coalesce(p_cancel_order_ids, '{}');
  v_open jsonb;
  v_cancelled integer := 0;
  v_seen integer := 0;
begin
  -- FOR UPDATE: place_order(), customer messages and requests wait for this
  -- (they lock the visit FOR SHARE), so no new order can appear below.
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

  if exists (
    select 1
    from public.orders o
    where o.visit_id = v_visit.id
      and o.restaurant_id = v_visit.restaurant_id
      and o.status in ('pending', 'accepted')
      and o.id <> all (v_confirmed)
  ) then
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', o.id,
             'status', o.status,
             'total', o.total,
             'summary', (
               select string_agg(i.quantity || '× ' || i.name_snapshot, ', ' order by i.created_at)
               from public.order_items i
               where i.order_id = o.id and i.restaurant_id = o.restaurant_id
             )
           ) order by o.created_at), '[]'::jsonb)
    into v_open
    from public.orders o
    where o.visit_id = v_visit.id
      and o.restaurant_id = v_visit.restaurant_id
      and o.status in ('pending', 'accepted');
    raise exception 'open_orders' using detail = v_open::text;
  end if;

  -- Only the confirmed ones, and only if they are still unserved.
  update public.orders o
  set status = 'cancelled', cancelled_by = 'staff'
  where o.visit_id = v_visit.id
    and o.restaurant_id = v_visit.restaurant_id
    and o.status in ('pending', 'accepted')
    and o.id = any (v_confirmed);
  get diagnostics v_cancelled = row_count;

  update public.service_requests r
  set status = 'seen', seen_at = now()
  where r.visit_id = v_visit.id
    and r.restaurant_id = v_visit.restaurant_id
    and r.status = 'open';
  get diagnostics v_seen = row_count;

  update public.visits v
  set status = 'closed', closed_at = now()
  where v.id = v_visit.id;

  return jsonb_build_object(
    'visit_id', v_visit.id,
    'table_id', v_visit.table_id,
    'cancelled', v_cancelled,
    'requests_seen', v_seen
  );
end;
$$;

-- Staff only.
revoke all on function public.close_visit(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.close_visit(uuid, uuid[]) to authenticated, service_role;

notify pgrst, 'reload schema';
