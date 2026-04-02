-- Enable RLS on all tables
alter table users enable row level security;
alter table drivers enable row level security;
alter table driver_sessions enable row level security;
alter table zones enable row level security;
alter table rides enable row level security;
alter table dispatch_attempts enable row level security;
alter table payments enable row level security;
alter table bids enable row level security;

-- USERS: users can read their own record; admins can read all
create policy "users_select_own" on users
  for select using (auth.uid() = id);

create policy "users_select_admin" on users
  for select using (
    exists (select 1 from users u where u.id = auth.uid() and u.role = 'admin')
  );

-- DRIVERS: drivers manage their own record; admins manage all
create policy "drivers_select_own" on drivers
  for select using (auth.uid() = user_id);

create policy "drivers_update_own" on drivers
  for update using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "drivers_admin" on drivers
  for all using (
    exists (select 1 from users u where u.id = auth.uid() and u.role = 'admin')
  );

-- DRIVER SESSIONS: drivers can only modify their own session
create policy "driver_sessions_select_own" on driver_sessions
  for select using (auth.uid() = driver_id);

create policy "driver_sessions_upsert_own" on driver_sessions
  for all using (auth.uid() = driver_id)
  with check (auth.uid() = driver_id);

-- Riders can see sessions of drivers assigned to their active ride
create policy "driver_sessions_rider_view" on driver_sessions
  for select using (
    exists (
      select 1 from rides r
      where r.driver_id = driver_id
        and r.rider_id = auth.uid()
        and r.status in ('accepted', 'in_progress')
    )
  );

-- ZONES: all authenticated users can read active zones
create policy "zones_read" on zones
  for select using (active = true);

-- RIDES: riders see their own rides; drivers see rides assigned to them or open bids in their zone
create policy "rides_rider_own" on rides
  for select using (auth.uid() = rider_id);

create policy "rides_driver_assigned" on rides
  for select using (auth.uid() = driver_id);

create policy "rides_driver_open_bids" on rides
  for select using (
    type = 'bid' and status = 'open' and
    exists (
      select 1 from driver_sessions ds
      where ds.driver_id = auth.uid()
        and ds.zone_id = rides.zone_id
        and ds.status in ('online', 'notified')
    )
  );

create policy "rides_admin" on rides
  for all using (
    exists (select 1 from users u where u.id = auth.uid() and u.role = 'admin')
  );

-- BIDS: drivers see their own bids; riders see bids on their rides
create policy "bids_driver_own" on bids
  for select using (auth.uid() = driver_id);

create policy "bids_rider_view" on bids
  for select using (
    exists (select 1 from rides r where r.id = ride_id and r.rider_id = auth.uid())
  );

-- PAYMENTS: riders see their own payments; admins see all
create policy "payments_rider_own" on payments
  for select using (
    exists (select 1 from rides r where r.id = ride_id and r.rider_id = auth.uid())
  );

create policy "payments_admin" on payments
  for all using (
    exists (select 1 from users u where u.id = auth.uid() and u.role = 'admin')
  );
