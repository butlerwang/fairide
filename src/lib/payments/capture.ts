import { createSupabaseAdmin } from '@/lib/supabase/server'
import { capturePayment, transferToDriver, PLATFORM_FEE_PERCENT, PLATFORM_RESERVE_CENTS } from '@/lib/stripe/client'
import { sendSms } from '@/lib/twilio/sms'

export interface CaptureResult {
  success: boolean
  error?: string
}

/**
 * Capture payment after a ride completes.
 * On failure: driver is paid from platform reserve, recovery scheduled for 24h.
 */
export async function captureRidePayment(rideId: string): Promise<CaptureResult> {
  const supabase = createSupabaseAdmin()

  // Get ride + payment + driver info
  const { data: ride } = await supabase
    .from('rides')
    .select('*, users!rider_id(phone)')
    .eq('id', rideId)
    .single()

  if (!ride || !ride.fare_cents) {
    return { success: false, error: 'Ride or fare not found' }
  }

  const { data: payment } = await supabase
    .from('payments')
    .select('*')
    .eq('ride_id', rideId)
    .single()

  if (!payment) {
    return { success: false, error: 'Payment record not found' }
  }

  const platformFeeCents = Math.round(ride.fare_cents * (PLATFORM_FEE_PERCENT / 100))
  const driverAmountCents = ride.fare_cents - platformFeeCents

  try {
    // Capture the pre-auth for actual fare amount
    await capturePayment(payment.stripe_payment_intent_id, ride.fare_cents)

    // Get driver's Stripe account
    const { data: driver } = await supabase
      .from('drivers')
      .select('stripe_account_id, user_id')
      .eq('user_id', ride.driver_id)
      .single()

    if (!driver?.stripe_account_id) {
      throw new Error('Driver has no Stripe account')
    }

    // Transfer 90% to driver
    const transfer = await transferToDriver(
      driverAmountCents,
      driver.stripe_account_id,
      rideId
    )

    // Update payment record
    await supabase
      .from('payments')
      .update({
        status: 'transferred',
        stripe_transfer_id: transfer.id,
        updated_at: new Date().toISOString(),
      })
      .eq('id', payment.id)

    // Update ride payment fee
    await supabase
      .from('rides')
      .update({ platform_fee_cents: platformFeeCents })
      .eq('id', rideId)

    // Increment driver ride count
    await supabase.rpc('increment_driver_ride_count' as never, { p_driver_id: driver.user_id })

    return { success: true }
  } catch (err) {
    console.error('[Payment] Capture failed for ride', rideId, ':', err)
    return handleCaptureFailed(rideId, payment.id, ride, driverAmountCents)
  }
}

/**
 * Handle a failed Stripe capture.
 * Driver is paid from platform reserve. Retry scheduled in 24h.
 */
async function handleCaptureFailed(
  rideId: string,
  paymentId: string,
  ride: { driver_id: string | null; fare_cents: number | null; users?: { phone: string } | null },
  driverAmountCents: number
): Promise<CaptureResult> {
  const supabase = createSupabaseAdmin()

  const retryAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()

  // Mark payment for retry
  await supabase
    .from('payments')
    .update({
      status: 'retry_pending',
      retry_at: retryAt,
      retry_count: 1,
      updated_at: new Date().toISOString(),
    })
    .eq('id', paymentId)

  // Notify rider
  const riderPhone = (ride.users as { phone: string } | null)?.phone
  if (riderPhone) {
    await sendSms(riderPhone, 'payment_failed')
  }

  // Pay driver from reserve (in production: transfer from platform Stripe balance)
  // For pilot: log the reserve payment, process manually if needed
  console.warn(
    `[Payment] Reserve payment needed for ride ${rideId}: $${(driverAmountCents / 100).toFixed(2)} to driver ${ride.driver_id}`
  )

  // In production: initiate transfer from platform account to driver
  if (ride.driver_id) {
    const { data: driver } = await supabase
      .from('drivers')
      .select('stripe_account_id')
      .eq('user_id', ride.driver_id)
      .single()

    if (driver?.stripe_account_id) {
      try {
        await transferToDriver(driverAmountCents, driver.stripe_account_id, rideId)
        console.log(`[Payment] Reserve payment sent to driver ${ride.driver_id}`)
      } catch (transferErr) {
        console.error('[Payment] Reserve transfer failed:', transferErr)
      }
    }
  }

  return { success: false, error: 'Payment captured failed — recovery initiated' }
}

/**
 * Retry a failed payment (called by cron after 24h).
 */
export async function retryFailedPayment(rideId: string): Promise<CaptureResult> {
  const supabase = createSupabaseAdmin()

  const { data: payment } = await supabase
    .from('payments')
    .select('*')
    .eq('ride_id', rideId)
    .eq('status', 'retry_pending')
    .single()

  if (!payment) return { success: false, error: 'No pending retry found' }

  const { data: ride } = await supabase
    .from('rides')
    .select('*, users!rider_id(phone, id)')
    .eq('id', rideId)
    .single()

  if (!ride?.fare_cents) return { success: false, error: 'Ride not found' }

  try {
    await capturePayment(payment.stripe_payment_intent_id, ride.fare_cents)

    await supabase
      .from('payments')
      .update({ status: 'captured', updated_at: new Date().toISOString() })
      .eq('id', payment.id)

    return { success: true }
  } catch {
    // Final failure — mark as failed, suspend rider if 3+ failures
    const riderId = (ride.users as { id: string } | null)?.id
    if (riderId) {
      await supabase.rpc('increment_rider_failure_count' as never, {
        p_rider_id: riderId,
        p_suspend_threshold: 3,
      })
    }

    await supabase
      .from('payments')
      .update({ status: 'failed', updated_at: new Date().toISOString() })
      .eq('id', payment.id)

    return { success: false, error: 'Retry failed — rider flagged' }
  }
}
