import { createSupabaseAdmin } from '@/lib/supabase/server'
import { sendSms } from '@/lib/twilio/sms'
import { latLngToWKT } from '@/lib/zones/validate'
import type { LatLng } from '@/lib/zones/validate'

const MAX_DISPATCH_ATTEMPTS = 3
const DRIVER_ACCEPT_WINDOW_MS = 30_000

export interface DispatchResult {
  accepted: boolean
  driverId?: string
  error?: string
}

/**
 * Dispatch a ride to the nearest available driver.
 * Uses optimistic locking: atomically sets driver_sessions.status = 'notified'.
 * Retries up to MAX_DISPATCH_ATTEMPTS times.
 */
export async function dispatchRide(
  rideId: string,
  zoneId: string,
  pickup: LatLng,
  forScheduled: boolean = false
): Promise<DispatchResult> {
  const supabase = createSupabaseAdmin()

  // Get sorted list of available drivers
  const { data: drivers, error: driversError } = await supabase.rpc(
    'get_available_drivers',
    {
      p_zone_id: zoneId,
      p_pickup: latLngToWKT(pickup),
      p_for_scheduled: forScheduled,
    }
  )

  if (driversError) {
    console.error('[Dispatch] get_available_drivers error:', driversError)
    return { accepted: false, error: 'Failed to query available drivers' }
  }

  if (!drivers || drivers.length === 0) {
    await cancelRide(rideId, 'No drivers available')
    return { accepted: false, error: 'No drivers available' }
  }

  // Update ride status to dispatching
  await supabase
    .from('rides')
    .update({ status: 'dispatching' })
    .eq('id', rideId)

  let attemptCount = 0

  for (const driver of drivers) {
    if (attemptCount >= MAX_DISPATCH_ATTEMPTS) break

    // Attempt optimistic lock on this driver's session
    const { data: lockAcquired, error: lockError } = await supabase.rpc(
      'dispatch_lock_driver',
      {
        p_driver_session_id: driver.session_id,
        p_ride_id: rideId,
      }
    )

    if (lockError || !lockAcquired) {
      // Driver was taken by another concurrent request — try next
      continue
    }

    attemptCount++

    // Record the attempt
    await supabase.from('dispatch_attempts').insert({
      ride_id: rideId,
      driver_id: driver.driver_id,
    })

    // Get driver's phone for SMS fallback
    const { data: driverUser } = await supabase
      .from('users')
      .select('phone')
      .eq('id', driver.driver_id)
      .single()

    // Get ride details for notification
    const { data: ride } = await supabase
      .from('rides')
      .select('fare_cents, pickup_address')
      .eq('id', rideId)
      .single()

    // Send SMS fallback notification to driver
    if (driverUser?.phone) {
      await sendSms(driverUser.phone, 'ride_request', {
        pickup: ride?.pickup_address ?? 'See app',
        fare: ride?.fare_cents ? `$${(ride.fare_cents / 100).toFixed(2)}` : '',
      })
    }

    // Wait for driver response (poll dispatch_attempts)
    const accepted = await waitForDriverResponse(rideId, driver.driver_id)

    if (accepted) {
      return { accepted: true, driverId: driver.driver_id }
    }

    // Driver declined or timed out — release the lock
    await supabase.rpc('dispatch_release_driver', {
      p_driver_session_id: driver.session_id,
    })

    // Mark attempt as declined/timeout
    await supabase
      .from('dispatch_attempts')
      .update({ response: 'timeout', responded_at: new Date().toISOString() })
      .eq('ride_id', rideId)
      .eq('driver_id', driver.driver_id)
      .eq('response', 'pending')
  }

  // All attempts exhausted
  await cancelRide(rideId, 'No drivers available after all attempts')

  // Notify rider
  const { data: riderUser } = await supabase
    .from('rides')
    .select('rider_id, users!rider_id(phone)')
    .eq('id', rideId)
    .single()

  const riderPhone = (riderUser as { users: { phone: string } } | null)?.users?.phone
  if (riderPhone) {
    await sendSms(riderPhone, 'no_drivers')
  }

  return { accepted: false, error: 'No drivers accepted after all attempts' }
}

/**
 * Poll for driver response for up to DRIVER_ACCEPT_WINDOW_MS.
 * Returns true if driver accepted, false if declined or timed out.
 */
async function waitForDriverResponse(
  rideId: string,
  driverId: string
): Promise<boolean> {
  const supabase = createSupabaseAdmin()
  const deadline = Date.now() + DRIVER_ACCEPT_WINDOW_MS
  const pollInterval = 1000 // 1 second

  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, pollInterval))

    const { data: attempt } = await supabase
      .from('dispatch_attempts')
      .select('response')
      .eq('ride_id', rideId)
      .eq('driver_id', driverId)
      .single()

    if (attempt?.response === 'accepted') return true
    if (attempt?.response === 'declined') return false
  }

  return false // Timeout
}

/**
 * Cancel a ride and release pre-auth.
 */
async function cancelRide(rideId: string, reason: string): Promise<void> {
  const supabase = createSupabaseAdmin()

  await supabase
    .from('rides')
    .update({
      status: 'cancelled',
      cancelled_at: new Date().toISOString(),
      cancel_reason: reason,
    })
    .eq('id', rideId)

  // Release Stripe pre-auth
  const { data: payment } = await supabase
    .from('payments')
    .select('stripe_payment_intent_id')
    .eq('ride_id', rideId)
    .single()

  if (payment?.stripe_payment_intent_id) {
    const { releasePreAuth } = await import('@/lib/stripe/client')
    await releasePreAuth(payment.stripe_payment_intent_id).catch((err) => {
      console.error('[Dispatch] Failed to release pre-auth:', err)
    })
  }
}
