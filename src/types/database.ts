export type UserRole = 'rider' | 'driver' | 'admin'
export type DriverStatus = 'pending' | 'approved' | 'active' | 'suspended'
export type DriverSessionStatus = 'online' | 'offline' | 'notified' | 'on_ride'
export type RideType = 'on_demand' | 'scheduled' | 'bid'
export type RideStatus =
  | 'requested'
  | 'confirmed'
  | 'pre_dispatch'
  | 'dispatching'
  | 'accepted'
  | 'in_progress'
  | 'completed'
  | 'cancelled'
  | 'open'
  | 'countered'
  | 'expired'
export type DispatchResponse = 'pending' | 'accepted' | 'declined' | 'timeout'
export type PaymentStatus = 'pre_auth' | 'captured' | 'transferred' | 'refunded' | 'failed' | 'retry_pending'
export type BidType = 'accept' | 'counter'
export type BidStatus = 'pending' | 'accepted' | 'declined' | 'expired'

export interface User {
  id: string
  phone: string
  role: UserRole
  created_at: string
}

export interface Driver {
  user_id: string
  status: DriverStatus
  checkr_report_id: string | null
  equity_shares: number
  ride_count: number
  stripe_account_id: string | null
  available_for_scheduled: boolean
  failure_count: number
  created_at: string
  updated_at: string
}

export interface Zone {
  id: string
  name: string
  polygon: unknown // GeoJSON geometry stored as PostGIS type
  active: boolean
  created_at: string
}

export interface DriverSession {
  id: string
  driver_id: string
  zone_id: string
  status: DriverSessionStatus
  last_location: unknown | null // PostGIS Point
  notified_ride_id: string | null
  updated_at: string
}

export interface Ride {
  id: string
  rider_id: string
  driver_id: string | null
  zone_id: string
  type: RideType
  status: RideStatus
  pickup_location: unknown // PostGIS Point
  dropoff_location: unknown // PostGIS Point
  pickup_address: string | null
  dropoff_address: string | null
  fare_cents: number | null
  platform_fee_cents: number | null
  stripe_payment_intent_id: string | null
  stripe_payment_method_id: string | null
  scheduled_at: string | null
  dispatch_window_start: string | null
  pre_auth_placed_at: string | null
  bid_price_cents: number | null
  bid_window_end: string | null
  created_at: string
  accepted_at: string | null
  completed_at: string | null
  cancelled_at: string | null
  cancel_reason: string | null
}

export interface DispatchAttempt {
  id: string
  ride_id: string
  driver_id: string
  sent_at: string
  response: DispatchResponse
  responded_at: string | null
}

export interface Payment {
  id: string
  ride_id: string
  stripe_payment_intent_id: string
  stripe_transfer_id: string | null
  status: PaymentStatus
  retry_at: string | null
  retry_count: number
  created_at: string
  updated_at: string
}

export interface Bid {
  id: string
  ride_id: string
  driver_id: string
  offered_price_cents: number
  type: BidType
  status: BidStatus
  created_at: string
  expires_at: string
}

type NoRelationships = { Relationships: [] }

// Database type for Supabase client
export interface Database {
  public: {
    Tables: {
      users: { Row: User; Insert: Omit<User, 'id' | 'created_at'>; Update: Partial<Omit<User, 'id'>> } & NoRelationships
      drivers: { Row: Driver; Insert: Omit<Driver, 'created_at' | 'updated_at'>; Update: Partial<Omit<Driver, 'user_id'>> } & NoRelationships
      zones: { Row: Zone; Insert: Omit<Zone, 'id' | 'created_at'>; Update: Partial<Omit<Zone, 'id'>> } & NoRelationships
      driver_sessions: { Row: DriverSession; Insert: Omit<DriverSession, 'id'>; Update: Partial<Omit<DriverSession, 'id' | 'driver_id'>> } & NoRelationships
      rides: { Row: Ride; Insert: Omit<Ride, 'id' | 'created_at' | 'dispatch_window_start'>; Update: Partial<Omit<Ride, 'id'>> } & NoRelationships
      dispatch_attempts: { Row: DispatchAttempt; Insert: Omit<DispatchAttempt, 'id' | 'sent_at'>; Update: Partial<Omit<DispatchAttempt, 'id'>> } & NoRelationships
      payments: { Row: Payment; Insert: Omit<Payment, 'id' | 'created_at' | 'updated_at'>; Update: Partial<Omit<Payment, 'id'>> } & NoRelationships
      bids: { Row: Bid; Insert: Omit<Bid, 'id' | 'created_at'>; Update: Partial<Omit<Bid, 'id'>> } & NoRelationships
    }
    Views: Record<string, { Row: Record<string, unknown>; Relationships: [] }>
    Functions: {
      dispatch_lock_driver: { Args: { p_driver_session_id: string; p_ride_id: string }; Returns: boolean }
      dispatch_release_driver: { Args: { p_driver_session_id: string }; Returns: void }
      calculate_fare_cents: { Args: { p_pickup: string; p_dropoff: string }; Returns: number }
      get_available_drivers: { Args: { p_zone_id: string; p_pickup: string; p_for_scheduled: boolean }; Returns: { session_id: string; driver_id: string; distance_meters: number }[] }
      validate_zone_point: { Args: { p_point: string; p_zone_id: string }; Returns: boolean }
      increment_driver_ride_count: { Args: { p_driver_id: string }; Returns: void }
      increment_rider_failure_count: { Args: { p_rider_id: string; p_suspend_threshold: number }; Returns: void }
    }
  }
}
