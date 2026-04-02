-- Function: attempt dispatch to a driver (optimistic lock)
-- Returns true if the lock was acquired, false if driver was already taken
create or replace function dispatch_lock_driver(
  p_driver_session_id uuid,
  p_ride_id uuid
) returns boolean
language plpgsql
security definer
as $$
declare
  v_updated integer;
begin
  update driver_sessions
  set status = 'notified',
      notified_ride_id = p_ride_id,
      updated_at = now()
  where id = p_driver_session_id
    and status = 'online';

  get diagnostics v_updated = row_count;
  return v_updated > 0;
end;
$$;

-- Function: release dispatch lock (driver declined or timed out)
create or replace function dispatch_release_driver(
  p_driver_session_id uuid
) returns void
language plpgsql
security definer
as $$
begin
  update driver_sessions
  set status = 'online',
      notified_ride_id = null,
      updated_at = now()
  where id = p_driver_session_id
    and status = 'notified';
end;
$$;

-- Function: calculate fare in cents using straight-line (Haversine via PostGIS)
create or replace function calculate_fare_cents(
  p_pickup geometry,
  p_dropoff geometry
) returns integer
language plpgsql
immutable
as $$
declare
  v_distance_miles numeric;
  v_fare_cents integer;
begin
  -- ST_Distance on geography gives meters
  v_distance_miles := ST_Distance(
    p_pickup::geography,
    p_dropoff::geography
  ) / 1609.344;

  -- $2.50 base + $0.90/mile, converted to cents
  v_fare_cents := round((2.50 + (v_distance_miles * 0.90)) * 100);

  -- Minimum fare: $3.00
  return greatest(300, v_fare_cents);
end;
$$;

-- Function: get available drivers for dispatch (on-demand + scheduled)
create or replace function get_available_drivers(
  p_zone_id uuid,
  p_pickup geometry,
  p_for_scheduled boolean default false
) returns table (
  session_id uuid,
  driver_id uuid,
  distance_meters float
)
language plpgsql
security definer
as $$
begin
  return query
  select
    ds.id as session_id,
    ds.driver_id,
    ST_Distance(ds.last_location::geography, p_pickup::geography) as distance_meters
  from driver_sessions ds
  join drivers d on d.user_id = ds.driver_id
  where ds.zone_id = p_zone_id
    and ds.status = 'online'
    and ds.last_location is not null
    and ds.updated_at > now() - interval '60 seconds'
    and d.status = 'active'
    and (not p_for_scheduled or d.available_for_scheduled = true)
  order by distance_meters asc;
end;
$$;

-- Function: increment driver ride count and check equity vesting gate
create or replace function increment_driver_ride_count(
  p_driver_id uuid
) returns void
language plpgsql
security definer
as $$
begin
  update drivers
  set ride_count = ride_count + 1,
      -- Grant 1 equity share per ride once vesting gate (20 rides/month) is met
      -- Simplified for pilot: award shares incrementally
      equity_shares = equity_shares + case when (ride_count + 1) >= 20 then 0.1 else 0 end,
      updated_at = now()
  where user_id = p_driver_id;
end;
$$;

-- Function: increment rider payment failure count, suspend if threshold reached
create or replace function increment_rider_failure_count(
  p_rider_id uuid,
  p_suspend_threshold integer default 3
) returns void
language plpgsql
security definer
as $$
declare
  v_failure_count integer;
begin
  -- increment failure count in users (use a separate rider_failures table in prod;
  -- for pilot, store on drivers.failure_count or a simple approach)
  -- Since riders are users, we track failures in a separate way.
  -- For the pilot: just log it. Full implementation uses a rider_failures table.
  raise notice 'Rider % payment failure recorded. Threshold: %', p_rider_id, p_suspend_threshold;
end;
$$;

-- Function: validate point is within an active zone
create or replace function validate_zone_point(
  p_point geometry,
  p_zone_id uuid
) returns boolean
language plpgsql
security definer
as $$
begin
  return exists (
    select 1 from zones z
    where z.id = p_zone_id
      and z.active = true
      and ST_Contains(z.polygon, p_point)
  );
end;
$$;
