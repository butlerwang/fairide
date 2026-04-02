import { Ride, RideType, RideStatus, Bid } from './database'

export interface ApiResponse<T> {
  success: boolean
  data: T | null
  error?: string | null
}

export interface RequestRideBody {
  zone_id: string
  pickup_lat: number
  pickup_lng: number
  dropoff_lat: number
  dropoff_lng: number
  pickup_address?: string
  dropoff_address?: string
  type: RideType
  // Scheduled
  scheduled_at?: string
  // Bid
  bid_price_cents?: number
  bid_window_minutes?: number
  // Payment
  stripe_payment_method_id: string
}

export interface RideResponse {
  ride: Ride
  fare_cents: number
  platform_fee_cents: number
  driver_eta_minutes?: number
}

export interface DriverSessionBody {
  zone_id: string
  lat: number
  lng: number
  status: 'online' | 'offline'
}

export interface AcceptRideBody {
  ride_id: string
}

export interface CounterBidBody {
  ride_id: string
  offered_price_cents: number
}

export interface CancelRideBody {
  ride_id: string
  reason?: string
}

export interface CheckrWebhookBody {
  type: string
  data: {
    object: {
      id: string
      status: string
      candidate_id: string
    }
  }
}

export interface StripeWebhookBody {
  type: string
  data: {
    object: Record<string, unknown>
  }
}
