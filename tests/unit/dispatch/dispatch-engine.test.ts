import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock Supabase admin
const mockSupabase = {
  rpc: vi.fn(),
  from: vi.fn().mockReturnThis(),
  select: vi.fn().mockReturnThis(),
  insert: vi.fn().mockReturnThis(),
  update: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  single: vi.fn(),
}

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseAdmin: () => mockSupabase,
}))

vi.mock('@/lib/twilio/sms', () => ({
  sendSms: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/lib/stripe/client', () => ({
  releasePreAuth: vi.fn().mockResolvedValue(undefined),
}))

import { dispatchRide } from '@/lib/dispatch/engine'

describe('dispatchRide', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    // Default: update ride status succeeds
    mockSupabase.update.mockReturnValue(mockSupabase)
    mockSupabase.eq.mockReturnValue(mockSupabase)
    mockSupabase.single.mockResolvedValue({ data: null, error: null })
    mockSupabase.insert.mockResolvedValue({ data: null, error: null })
    mockSupabase.select.mockReturnValue(mockSupabase)
  })

  it('returns accepted=false and cancels when no drivers available', async () => {
    mockSupabase.rpc
      .mockResolvedValueOnce({ data: [], error: null }) // get_available_drivers
    mockSupabase.update.mockReturnValue({
      eq: vi.fn().mockResolvedValue({ data: null, error: null }),
    })

    const result = await dispatchRide('ride-1', 'zone-1', { lat: 30.27, lng: -97.74 })
    expect(result.accepted).toBe(false)
    expect(result.error).toContain('No drivers available')
  })

  it('acquires optimistic lock on first available driver', async () => {
    const drivers = [
      { session_id: 'session-1', driver_id: 'driver-1', distance_meters: 500 },
    ]
    mockSupabase.rpc
      .mockResolvedValueOnce({ data: drivers, error: null })  // get_available_drivers
      .mockResolvedValueOnce({ data: true, error: null })     // dispatch_lock_driver

    mockSupabase.single
      .mockResolvedValueOnce({ data: { phone: '+15005550001' }, error: null }) // driver phone
      .mockResolvedValueOnce({ data: { fare_cents: 700, pickup_address: '123 Main' }, error: null }) // ride
      .mockResolvedValueOnce({ data: { response: 'accepted' }, error: null }) // dispatch attempt poll

    const result = await dispatchRide('ride-1', 'zone-1', { lat: 30.27, lng: -97.74 })
    expect(result.accepted).toBe(true)
    expect(result.driverId).toBe('driver-1')
  })

  it('skips to next driver when optimistic lock fails', async () => {
    const drivers = [
      { session_id: 'session-1', driver_id: 'driver-1', distance_meters: 500 },
      { session_id: 'session-2', driver_id: 'driver-2', distance_meters: 800 },
    ]
    mockSupabase.rpc
      .mockResolvedValueOnce({ data: drivers, error: null }) // get_available_drivers
      .mockResolvedValueOnce({ data: false, error: null })   // lock fails for driver-1
      .mockResolvedValueOnce({ data: true, error: null })    // lock succeeds for driver-2

    mockSupabase.single
      .mockResolvedValueOnce({ data: { phone: '+15005550002' }, error: null })
      .mockResolvedValueOnce({ data: { fare_cents: 700, pickup_address: '123 Main' }, error: null })
      .mockResolvedValueOnce({ data: { response: 'accepted' }, error: null })

    const result = await dispatchRide('ride-1', 'zone-1', { lat: 30.27, lng: -97.74 })
    expect(result.accepted).toBe(true)
    expect(result.driverId).toBe('driver-2')
  })
})
