import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdmin } from '@/lib/supabase/server'
import { dispatchRide } from '@/lib/dispatch/engine'
import { createPreAuth } from '@/lib/stripe/client'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest): Promise<NextResponse> {
  // Verify cron secret
  const authHeader = req.headers.get('authorization')
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const admin = createSupabaseAdmin()
  const now = new Date().toISOString()

  // Find scheduled rides ready for pre-auth placement (T-24h window)
  const in24h = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
  const { data: preAuthRides } = await admin
    .from('rides')
    .select('id, stripe_payment_method_id, rider_id, zone_id, fare_cents')
    .eq('status', 'confirmed')
    .eq('type', 'scheduled')
    .is('pre_auth_placed_at', null)
    .lte('scheduled_at', in24h)

  // Place pre-auths for rides within 24h window
  for (const ride of preAuthRides ?? []) {
    if (!ride.stripe_payment_method_id || !ride.fare_cents) continue
    try {
      const intent = await createPreAuth(
        ride.stripe_payment_method_id,
        `fairide_${ride.rider_id}`,
        `Scheduled ride pre-auth`
      )
      await admin
        .from('rides')
        .update({
          stripe_payment_intent_id: intent.id,
          pre_auth_placed_at: now,
        })
        .eq('id', ride.id)

      await admin.from('payments').insert({
        ride_id: ride.id,
        stripe_payment_intent_id: intent.id,
        status: 'pre_auth',
      })
    } catch (err) {
      console.error(`[Cron] Pre-auth failed for ride ${ride.id}:`, err)
      // Notify rider (pre-auth failed)
      const { data: riderUser } = await admin
        .from('users')
        .select('phone')
        .eq('id', ride.rider_id)
        .single()
      if (riderUser?.phone) {
        const { sendSms } = await import('@/lib/twilio/sms')
        await sendSms(riderUser.phone, 'pre_auth_failed')
      }
    }
  }

  // Find confirmed scheduled rides at T-30min dispatch window
  // Atomic transition to pre_dispatch to prevent double-fire
  const { data: dispatchRides } = await admin
    .from('rides')
    .select('id, zone_id, pickup_location, stripe_payment_intent_id')
    .eq('status', 'confirmed')
    .eq('type', 'scheduled')
    .not('stripe_payment_intent_id', 'is', null) // Pre-auth must exist
    .lte('dispatch_window_start', now)

  let dispatched = 0
  let failed = 0

  for (const ride of dispatchRides ?? []) {
    // Atomic status transition (prevents double-fire from concurrent cron invocations)
    const { count } = await admin
      .from('rides')
      .update({ status: 'pre_dispatch' })
      .eq('id', ride.id)
      .eq('status', 'confirmed')  // Only transition if still confirmed
      .select('id')

    if (!count || count === 0) continue  // Another invocation already handled this

    // Dispatch in background
    dispatchRide(ride.id, ride.zone_id, extractCoords(ride.pickup_location), true)
      .then((result) => {
        if (result.accepted) dispatched++
        else failed++
      })
      .catch(console.error)
  }

  // Retry failed payments
  const { data: retryPayments } = await admin
    .from('payments')
    .select('ride_id')
    .eq('status', 'retry_pending')
    .lte('retry_at', now)

  for (const p of retryPayments ?? []) {
    const { retryFailedPayment } = await import('@/lib/payments/capture')
    await retryFailedPayment(p.ride_id).catch(console.error)
  }

  return NextResponse.json({
    ok: true,
    pre_auths_processed: preAuthRides?.length ?? 0,
    dispatch_triggered: dispatchRides?.length ?? 0,
    retries_processed: retryPayments?.length ?? 0,
  })
}

/** Extract lat/lng from PostGIS WKT or GeoJSON point */
function extractCoords(location: unknown): { lat: number; lng: number } {
  if (typeof location === 'string' && location.includes('POINT')) {
    const match = location.match(/POINT\(([^ ]+) ([^)]+)\)/)
    if (match) return { lat: parseFloat(match[2]), lng: parseFloat(match[1]) }
  }
  return { lat: 30.27, lng: -97.74 } // Fallback: Austin, TX
}
