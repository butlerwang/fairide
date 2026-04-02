-- Enable extensions
create extension if not exists "uuid-ossp";
create extension if not exists "postgis";
create extension if not exists "pg_cron";

-- ENUMS
create type user_role as enum ('rider', 'driver', 'admin');
create type driver_status as enum ('pending', 'approved', 'active', 'suspended');
create type driver_session_status as enum ('online', 'offline', 'notified', 'on_ride');
create type ride_type as enum ('on_demand', 'scheduled', 'bid');
create type ride_status as enum (
  'requested',     -- on_demand: initial state
  'confirmed',     -- scheduled: booked, waiting for dispatch window
  'pre_dispatch',  -- scheduled: within dispatch window, looking for driver
  'dispatching',   -- all types: actively notifying drivers
  'accepted',      -- all types: driver accepted
  'in_progress',   -- all types: ride underway
  'completed',     -- all types: ride finished
  'cancelled',     -- all types: cancelled
  'open',          -- bid: visible to drivers
  'countered',     -- bid: driver submitted counter offer
  'expired'        -- bid: window expired with no accepted driver
);
create type dispatch_response as enum ('pending', 'accepted', 'declined', 'timeout');
create type payment_status as enum (
  'pre_auth',
  'captured',
  'transferred',
  'refunded',
  'failed',
  'retry_pending'
);
create type bid_type as enum ('accept', 'counter');
create type bid_status as enum ('pending', 'accepted', 'declined', 'expired');

-- USERS TABLE
create table users (
  id uuid primary key default uuid_generate_v4(),
  phone text not null unique,
  role user_role not null default 'rider',
  created_at timestamptz not null default now()
);

-- DRIVERS TABLE
create table drivers (
  user_id uuid primary key references users(id) on delete cascade,
  status driver_status not null default 'pending',
  checkr_report_id text,
  equity_shares numeric(10, 4) not null default 0,
  ride_count integer not null default 0,
  stripe_account_id text,
  available_for_scheduled boolean not null default false,
  failure_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ZONES TABLE
create table zones (
  id uuid primary key default uuid_generate_v4(),
  name text not null,
  polygon geometry(Polygon, 4326) not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- DRIVER SESSIONS TABLE
create table driver_sessions (
  id uuid primary key default uuid_generate_v4(),
  driver_id uuid not null references drivers(user_id) on delete cascade,
  zone_id uuid not null references zones(id),
  status driver_session_status not null default 'offline',
  last_location geometry(Point, 4326),
  notified_ride_id uuid,  -- FK added after rides table
  updated_at timestamptz not null default now()
);

-- RIDES TABLE
create table rides (
  id uuid primary key default uuid_generate_v4(),
  rider_id uuid not null references users(id),
  driver_id uuid references users(id),
  zone_id uuid not null references zones(id),
  type ride_type not null,
  status ride_status not null,
  pickup_location geometry(Point, 4326) not null,
  dropoff_location geometry(Point, 4326) not null,
  pickup_address text,
  dropoff_address text,
  fare_cents integer,
  platform_fee_cents integer,
  stripe_payment_intent_id text,
  stripe_payment_method_id text,
  -- Scheduled ride fields
  scheduled_at timestamptz,
  dispatch_window_start timestamptz generated always as (scheduled_at - interval '30 minutes') stored,
  pre_auth_placed_at timestamptz,
  -- Bid fields
  bid_price_cents integer,
  bid_window_end timestamptz,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  cancel_reason text
);

-- Add FK for driver_sessions.notified_ride_id now that rides exists
alter table driver_sessions
  add constraint fk_notified_ride
  foreign key (notified_ride_id) references rides(id) on delete set null;

-- DISPATCH ATTEMPTS TABLE
create table dispatch_attempts (
  id uuid primary key default uuid_generate_v4(),
  ride_id uuid not null references rides(id) on delete cascade,
  driver_id uuid not null references drivers(user_id),
  sent_at timestamptz not null default now(),
  response dispatch_response not null default 'pending',
  responded_at timestamptz
);

-- PAYMENTS TABLE
create table payments (
  id uuid primary key default uuid_generate_v4(),
  ride_id uuid not null unique references rides(id) on delete cascade,
  stripe_payment_intent_id text not null,
  stripe_transfer_id text,
  status payment_status not null default 'pre_auth',
  retry_at timestamptz,
  retry_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- BIDS TABLE
create table bids (
  id uuid primary key default uuid_generate_v4(),
  ride_id uuid not null references rides(id) on delete cascade,
  driver_id uuid not null references drivers(user_id),
  offered_price_cents integer not null,
  type bid_type not null,
  status bid_status not null default 'pending',
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
