-- Spatial indexes for PostGIS queries
create index idx_driver_sessions_location on driver_sessions using gist(last_location);
create index idx_zones_polygon on zones using gist(polygon);

-- One active session per driver (enables upsert on conflict)
create unique index idx_driver_sessions_unique_driver on driver_sessions(driver_id);

-- Dispatch performance indexes
create index idx_driver_sessions_online on driver_sessions(zone_id, status, updated_at)
  where status = 'online';

-- Scheduled ride cron index (partial - only confirmed rides need dispatch check)
create index idx_rides_dispatch_window on rides(status, dispatch_window_start)
  where status = 'confirmed';

-- Bid rides index for zone browsing
create index idx_rides_open_bids on rides(zone_id, status, type, bid_window_end)
  where status = 'open' and type = 'bid';

-- General ride lookups
create index idx_rides_rider on rides(rider_id, created_at desc);
create index idx_rides_driver on rides(driver_id, created_at desc);
create index idx_rides_status on rides(status, created_at desc);

-- Payment retry index
create index idx_payments_retry on payments(retry_at, status)
  where status = 'retry_pending';
