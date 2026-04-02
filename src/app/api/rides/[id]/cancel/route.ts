import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer, createSupabaseAdmin } from '@/lib/supabase/server'
import { chargeCancellationFee, releasePreAuth } from '@/lib/stripe/client'
import { sendSms } from '@/lib/twilio/sms'
import type { ApiResponse } from '@/types/api'

const CANCELLABLE_STATUSES = ['requested', 'confirmed', 'open', 'countered', 'dispatching', 'accepted'] as const
const LATE_CANCEL_STATUSES = ['dispatching', 'accepted'] as const

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse<ApiResponse<{ cancelled: boolean }>>> {
  try {
    const { id: rideId } = await params

    const supabase = await createSupabaseServer()
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json({ success: false, data: null, error: 'Unauthorized' }, { status: 401 })
    }

    let reason: string | undefined
    try {
      const body = await req.json()
      reason = body?.reason
    } catch {
      // Body is optional — continue without it
    }

    const admin = createSupabaseAdmin()

    const { data: ride } = await admin
      .from('rides')
      .select('*, users!rider_id(phone, id)')
      .eq('id', rideId)
      .single()

    if (!ride) {
      return NextResponse.json({ success: false, data: null, error: 'Ride not found' }, { status: 404 })
    }

    const isRider = ride.rider_id === user.id
    const isDriver = ride.driver_id === user.id

    if (!isRider && !isDriver) {
      return NextResponse.json({ success: false, data: null, error: 'Forbidden' }, { status: 403 })
    }

    if (!CANCELLABLE_STATUSES.includes(ride.status as typeof CANCELLABLE_STATUSES[number])) {
      return NextResponse.json(
        { success: false, data: null, error: `Ride cannot be cancelled in status: ${ride.status}` },
        { status: 409 }
      )
    }

    // Charge late cancellation fee — soft failure only
    if (
      LATE_CANCEL_STATUSES.includes(ride.status as typeof LATE_CANCEL_STATUSES[number]) &&
      ride.stripe_payment_method_id
    ) {
      try {
        await chargeCancellationFee(
          ride.stripe_payment_method_id,
          `fairide_${user.id}`,
          rideId
        )
      } catch (feeErr) {
        console.error('[API] Cancellation fee charge failed for ride', rideId, ':', feeErr)
      }
    }

    // Release pre-auth — soft failure only
    if (ride.stripe_payment_intent_id) {
      try {
        await releasePreAuth(ride.stripe_payment_intent_id)
      } catch (releaseErr) {
        console.error('[API] Pre-auth release failed for ride', rideId, ':', releaseErr)
      }
    }

    // Mark ride cancelled
    const { error: updateError } = await admin
      .from('rides')
      .update({
        status: 'cancelled',
        cancelled_at: new Date().toISOString(),
        cancel_reason: reason ?? 'User cancelled',
      })
      .eq('id', rideId)

    if (updateError) {
      console.error('[API] Failed to update ride status to cancelled:', updateError)
      return NextResponse.json({ success: false, data: null, error: 'Failed to cancel ride' }, { status: 500 })
    }

    // Return driver to online status
    if (ride.driver_id) {
      const { error: sessionError } = await admin
        .from('driver_sessions')
        .update({ status: 'online', updated_at: new Date().toISOString() })
        .eq('driver_id', ride.driver_id)

      if (sessionError) {
        console.error('[API] Failed to reset driver session for driver', ride.driver_id, ':', sessionError)
      }
    }

    // Notify the other party
    if (isRider && ride.driver_id) {
      const { data: driverUser } = await admin
        .from('users')
        .select('phone')
        .eq('id', ride.driver_id)
        .single()

      if (driverUser?.phone) {
        await sendSms(driverUser.phone, 'ride_cancelled_by_rider', {
          ride_id: rideId,
        })
      }
    } else if (isDriver) {
      const riderPhone = (ride.users as { phone: string } | null)?.phone
      if (riderPhone) {
        await sendSms(riderPhone, 'ride_cancelled_by_driver', {
          ride_id: rideId,
        })
      }
    }

    return NextResponse.json({ success: true, data: { cancelled: true } })
  } catch (err) {
    console.error('[API] POST /api/rides/[id]/cancel error:', err)
    return NextResponse.json({ success: false, data: null, error: 'Internal server error' }, { status: 500 })
  }
}
