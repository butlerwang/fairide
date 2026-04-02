import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createSupabaseServer, createSupabaseAdmin } from '@/lib/supabase/server'
import { validateRidePoints, calculateFare, latLngToWKT } from '@/lib/zones/validate'
import { createPreAuth, PRE_AUTH_AMOUNT_CENTS } from '@/lib/stripe/client'
import { dispatchRide } from '@/lib/dispatch/engine'
import type { ApiResponse, RideResponse } from '@/types/api'

const RequestRideSchema = z.object({
  zone_id: z.string().uuid(),
  pickup_lat: z.number().min(-90).max(90),
  pickup_lng: z.number().min(-180).max(180),
  dropoff_lat: z.number().min(-90).max(90),
  dropoff_lng: z.number().min(-180).max(180),
  pickup_address: z.string().optional(),
  dropoff_address: z.string().optional(),
  type: z.enum(['on_demand', 'scheduled', 'bid']),
  scheduled_at: z.string().datetime().optional(),
  bid_price_cents: z.number().int().min(300).optional(),
  bid_window_minutes: z.number().int().min(5).max(60).optional(),
  stripe_payment_method_id: z.string().min(1),
})

export async function POST(req: NextRequest): Promise<NextResponse<ApiResponse<RideResponse>>> {
  try {
    const supabase = await createSupabaseServer()
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json({ success: false, data: null, error: 'Unauthorized' }, { status: 401 })
    }

    const body = await req.json()
    const parsed = RequestRideSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, data: null, error: parsed.error.issues[0]?.message ?? "Validation error" },
        { status: 400 }
      )
    }

    const data = parsed.data
    const admin = createSupabaseAdmin()

    // Validate zone points
    const zoneValidation = await validateRidePoints(
      admin,
      data.zone_id,
      { lat: data.pickup_lat, lng: data.pickup_lng },
      { lat: data.dropoff_lat, lng: data.dropoff_lng }
    )
    if (!zoneValidation.valid) {
      return NextResponse.json(
        { success: false, data: null, error: zoneValidation.error },
        { status: 422 }
      )
    }

    // Calculate fare
    const fareCents = await calculateFare(
      admin,
      { lat: data.pickup_lat, lng: data.pickup_lng },
      { lat: data.dropoff_lat, lng: data.dropoff_lng }
    )
    const platformFeeCents = Math.round(fareCents * 0.10)

    // Get or create Stripe customer for rider
    // For pilot: use user.id as customer idempotency key
    const stripeCustomerId = `fairide_${user.id}`

    // Determine initial status and payment timing
    const isScheduled = data.type === 'scheduled'
    const isBid = data.type === 'bid'
    const now = new Date()

    let preAuthIntentId: string | null = null
    let initialStatus: string

    if (isScheduled) {
      // For scheduled rides: don't pre-auth now, store payment method only
      // Pre-auth will be placed at T-24h by cron
      initialStatus = 'confirmed'
      preAuthIntentId = null
    } else {
      // On-demand and bid: pre-auth immediately
      try {
        const intent = await createPreAuth(
          data.stripe_payment_method_id,
          stripeCustomerId,
          `Fairide ${data.type} ride`
        )
        preAuthIntentId = intent.id
      } catch (stripeErr: unknown) {
        const message = stripeErr instanceof Error ? stripeErr.message : 'Unknown error'
        return NextResponse.json(
          { success: false, data: null, error: `Payment pre-authorization failed: ${message}` },
          { status: 402 }
        )
      }
      initialStatus = isBid ? 'open' : 'requested'
    }

    // Create ride record
    const { data: ride, error: rideError } = await admin
      .from('rides')
      .insert({
        rider_id: user.id,
        zone_id: data.zone_id,
        type: data.type,
        status: initialStatus as never,
        pickup_location: latLngToWKT({ lat: data.pickup_lat, lng: data.pickup_lng }),
        dropoff_location: latLngToWKT({ lat: data.dropoff_lat, lng: data.dropoff_lng }),
        pickup_address: data.pickup_address ?? null,
        dropoff_address: data.dropoff_address ?? null,
        fare_cents: fareCents,
        platform_fee_cents: platformFeeCents,
        stripe_payment_intent_id: preAuthIntentId,
        stripe_payment_method_id: data.stripe_payment_method_id,
        scheduled_at: data.scheduled_at ?? null,
        bid_price_cents: data.bid_price_cents ?? null,
        bid_window_end: isBid
          ? new Date(now.getTime() + (data.bid_window_minutes ?? 15) * 60_000).toISOString()
          : null,
      })
      .select()
      .single()

    if (rideError || !ride) {
      return NextResponse.json(
        { success: false, data: null, error: 'Failed to create ride' },
        { status: 500 }
      )
    }

    // Create payment record (if pre-auth exists)
    if (preAuthIntentId) {
      await admin.from('payments').insert({
        ride_id: ride.id,
        stripe_payment_intent_id: preAuthIntentId,
        status: 'pre_auth',
      })
    }

    // Trigger dispatch for on-demand rides (async — don't await in request handler)
    if (data.type === 'on_demand') {
      dispatchRide(
        ride.id,
        data.zone_id,
        { lat: data.pickup_lat, lng: data.pickup_lng },
        false
      ).catch((err) => console.error('[API] Dispatch error:', err))
    }

    return NextResponse.json({
      success: true,
      data: {
        ride: ride as never,
        fare_cents: fareCents,
        platform_fee_cents: platformFeeCents,
      },
    })
  } catch (err) {
    console.error('[API] POST /api/rides error:', err)
    return NextResponse.json({ success: false, data: null, error: 'Internal server error' }, { status: 500 })
  }
}
