import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createSupabaseServer, createSupabaseAdmin } from '@/lib/supabase/server'
import { sendSms } from '@/lib/twilio/sms'
import type { ApiResponse } from '@/types/api'

const CounterSchema = z.object({
  offered_price_cents: z.number().int().min(100).max(10000),
})

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse<ApiResponse<{ bid_id: string }>>> {
  try {
    const { id: rideId } = await params

    const supabase = await createSupabaseServer()
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json({ success: false, data: null, error: 'Unauthorized' }, { status: 401 })
    }

    const admin = createSupabaseAdmin()

    // Verify user is an active driver
    const { data: driver } = await admin
      .from('drivers')
      .select('status')
      .eq('user_id', user.id)
      .single()

    if (!driver || driver.status !== 'active') {
      return NextResponse.json({ success: false, data: null, error: 'Driver not active' }, { status: 403 })
    }

    const body = await req.json()
    const parsed = CounterSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, data: null, error: parsed.error.issues[0]?.message ?? "Validation error" },
        { status: 400 }
      )
    }

    const { offered_price_cents } = parsed.data

    // Get the ride with rider contact info
    const { data: ride } = await admin
      .from('rides')
      .select('*, users!rider_id(phone)')
      .eq('id', rideId)
      .single()

    if (!ride) {
      return NextResponse.json({ success: false, data: null, error: 'Ride not found' }, { status: 404 })
    }

    if (ride.type !== 'bid') {
      return NextResponse.json({ success: false, data: null, error: 'Ride is not a bid ride' }, { status: 409 })
    }

    if (ride.status !== 'open') {
      return NextResponse.json(
        { success: false, data: null, error: `Ride is not open for bidding (status: ${ride.status})` },
        { status: 409 }
      )
    }

    // Check bid window
    if (ride.bid_window_end && new Date(ride.bid_window_end) < new Date()) {
      const { error: expireError } = await admin
        .from('rides')
        .update({ status: 'expired' })
        .eq('id', rideId)
        .eq('status', 'open')

      if (expireError) {
        console.error('[API] Failed to expire ride', rideId, ':', expireError)
      }

      return NextResponse.json(
        { success: false, data: null, error: 'Bid window has expired' },
        { status: 409 }
      )
    }

    // Insert counter bid
    const bidExpiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString()

    const { data: bid, error: bidError } = await admin
      .from('bids')
      .insert({
        ride_id: rideId,
        driver_id: user.id,
        offered_price_cents,
        type: 'counter',
        status: 'pending',
        expires_at: bidExpiresAt,
      })
      .select()
      .single()

    if (bidError || !bid) {
      console.error('[API] Failed to insert counter bid:', bidError)
      return NextResponse.json({ success: false, data: null, error: 'Failed to submit counter bid' }, { status: 500 })
    }

    // Update ride status
    const { error: rideUpdateError } = await admin
      .from('rides')
      .update({ status: 'countered' })
      .eq('id', rideId)

    if (rideUpdateError) {
      console.error('[API] Failed to update ride to countered:', rideUpdateError)
    }

    // Notify rider
    const riderPhone = (ride.users as { phone: string } | null)?.phone
    if (riderPhone) {
      const { data: driverUser } = await admin
        .from('users')
        .select('phone')
        .eq('id', user.id)
        .single()

      await sendSms(riderPhone, 'bid_countered', {
        amount: `$${(offered_price_cents / 100).toFixed(2)}`,
        driver_name: driverUser?.phone ?? 'Your driver',
      })
    }

    return NextResponse.json({ success: true, data: { bid_id: bid.id } })
  } catch (err) {
    console.error('[API] POST /api/rides/[id]/counter error:', err)
    return NextResponse.json({ success: false, data: null, error: 'Internal server error' }, { status: 500 })
  }
}
