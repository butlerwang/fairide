import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createSupabaseServer, createSupabaseAdmin } from '@/lib/supabase/server'
import { sendSms } from '@/lib/twilio/sms'
import type { ApiResponse } from '@/types/api'

const AcceptBidSchema = z.object({
  bid_id: z.string().uuid(),
})

// GET /api/bids — driver lists open bids in their zone
export async function GET(
  _req: NextRequest
): Promise<NextResponse<ApiResponse<{ bids: unknown[] }>>> {
  try {
    const supabase = await createSupabaseServer()
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json({ success: false, data: null, error: 'Unauthorized' }, { status: 401 })
    }

    const admin = createSupabaseAdmin()

    // Verify active driver
    const { data: driver } = await admin
      .from('drivers')
      .select('status')
      .eq('user_id', user.id)
      .single()

    if (!driver || driver.status !== 'active') {
      return NextResponse.json({ success: false, data: null, error: 'Driver not active' }, { status: 403 })
    }

    // Get driver's active session for zone
    const { data: session } = await admin
      .from('driver_sessions')
      .select('zone_id, status')
      .eq('driver_id', user.id)
      .eq('status', 'online')
      .order('updated_at', { ascending: false })
      .limit(1)
      .single()

    if (!session?.zone_id) {
      return NextResponse.json({ success: true, data: { bids: [] } })
    }

    const now = new Date().toISOString()

    const { data: bids, error: bidsError } = await admin
      .from('rides')
      .select('*')
      .eq('type', 'bid')
      .in('status', ['open', 'countered'])
      .eq('zone_id', session.zone_id)
      .or(`bid_window_end.is.null,bid_window_end.gt.${now}`)

    if (bidsError) {
      console.error('[API] Failed to fetch bids:', bidsError)
      return NextResponse.json({ success: false, data: null, error: 'Failed to fetch bids' }, { status: 500 })
    }

    return NextResponse.json({ success: true, data: { bids: bids ?? [] } })
  } catch (err) {
    console.error('[API] GET /api/bids error:', err)
    return NextResponse.json({ success: false, data: null, error: 'Internal server error' }, { status: 500 })
  }
}

// POST /api/bids — rider accepts a driver's counter bid
export async function POST(
  req: NextRequest
): Promise<NextResponse<ApiResponse<{ accepted: boolean }>>> {
  try {
    const supabase = await createSupabaseServer()
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json({ success: false, data: null, error: 'Unauthorized' }, { status: 401 })
    }

    const body = await req.json()
    const parsed = AcceptBidSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, data: null, error: parsed.error.issues[0]?.message ?? "Validation error" },
        { status: 400 }
      )
    }

    const { bid_id } = parsed.data
    const admin = createSupabaseAdmin()

    // Get the bid with its ride
    const { data: bid } = await admin
      .from('bids')
      .select('*, rides!ride_id(rider_id, status)')
      .eq('id', bid_id)
      .single()

    if (!bid) {
      return NextResponse.json({ success: false, data: null, error: 'Bid not found' }, { status: 404 })
    }

    if (bid.type !== 'counter') {
      return NextResponse.json({ success: false, data: null, error: 'Bid is not a counter offer' }, { status: 409 })
    }

    if (bid.status !== 'pending') {
      return NextResponse.json(
        { success: false, data: null, error: `Bid is no longer pending (status: ${bid.status})` },
        { status: 409 }
      )
    }

    const ride = bid.rides as { rider_id: string; status: string } | null
    if (!ride || ride.rider_id !== user.id) {
      return NextResponse.json({ success: false, data: null, error: 'Forbidden' }, { status: 403 })
    }

    // Check bid expiry
    if (bid.expires_at && new Date(bid.expires_at) < new Date()) {
      return NextResponse.json({ success: false, data: null, error: 'Bid has expired' }, { status: 409 })
    }

    const rideId = bid.ride_id

    // Accept this bid
    const { error: bidUpdateError } = await admin
      .from('bids')
      .update({ status: 'accepted' })
      .eq('id', bid_id)

    if (bidUpdateError) {
      console.error('[API] Failed to accept bid:', bidUpdateError)
      return NextResponse.json({ success: false, data: null, error: 'Failed to accept bid' }, { status: 500 })
    }

    // Update ride to dispatching with this driver and price
    const { error: rideUpdateError } = await admin
      .from('rides')
      .update({
        status: 'dispatching',
        bid_price_cents: bid.offered_price_cents,
        driver_id: bid.driver_id,
      })
      .eq('id', rideId)

    if (rideUpdateError) {
      console.error('[API] Failed to update ride after bid accept:', rideUpdateError)
      return NextResponse.json({ success: false, data: null, error: 'Failed to update ride' }, { status: 500 })
    }

    // Expire all other bids for this ride
    const { error: expireError } = await admin
      .from('bids')
      .update({ status: 'expired' })
      .eq('ride_id', rideId)
      .neq('id', bid_id)

    if (expireError) {
      console.error('[API] Failed to expire other bids for ride', rideId, ':', expireError)
    }

    // Set driver session to on_ride
    const { error: sessionError } = await admin
      .from('driver_sessions')
      .update({ status: 'on_ride', updated_at: new Date().toISOString() })
      .eq('driver_id', bid.driver_id)

    if (sessionError) {
      console.error('[API] Failed to update driver session to on_ride:', sessionError)
    }

    // Notify driver
    const { data: driverUser } = await admin
      .from('users')
      .select('phone')
      .eq('id', bid.driver_id)
      .single()

    if (driverUser?.phone) {
      await sendSms(driverUser.phone, 'bid_accepted', {
        ride_id: rideId,
      })
    }

    return NextResponse.json({ success: true, data: { accepted: true } })
  } catch (err) {
    console.error('[API] POST /api/bids error:', err)
    return NextResponse.json({ success: false, data: null, error: 'Internal server error' }, { status: 500 })
  }
}
