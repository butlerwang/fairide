import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer, createSupabaseAdmin } from '@/lib/supabase/server'
import { captureRidePayment } from '@/lib/payments/capture'
import { sendSms } from '@/lib/twilio/sms'
import type { ApiResponse } from '@/types/api'

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse<ApiResponse<{ completed: boolean }>>> {
  const { id: rideId } = await params

  const supabase = await createSupabaseServer()
  const { data: { user }, error: authError } = await supabase.auth.getUser()

  if (authError || !user) {
    return NextResponse.json({ success: false, data: null, error: 'Unauthorized' }, { status: 401 })
  }

  const admin = createSupabaseAdmin()

  const { data: ride } = await admin
    .from('rides')
    .select('*, users!rider_id(phone)')
    .eq('id', rideId)
    .eq('driver_id', user.id)
    .single()

  if (!ride || ride.status !== 'in_progress') {
    return NextResponse.json(
      { success: false, data: null, error: 'Ride not in progress' },
      { status: 409 }
    )
  }

  // Mark ride completed
  await admin
    .from('rides')
    .update({
      status: 'completed',
      completed_at: new Date().toISOString(),
    })
    .eq('id', rideId)

  // Update driver session back to online
  await admin
    .from('driver_sessions')
    .update({ status: 'online', updated_at: new Date().toISOString() })
    .eq('driver_id', user.id)

  // Capture payment (async — don't block the response)
  captureRidePayment(rideId).catch((err) => {
    console.error('[API] Payment capture failed for ride', rideId, ':', err)
  })

  // Notify both parties
  const riderPhone = (ride.users as { phone: string } | null)?.phone
  if (riderPhone && ride.fare_cents) {
    await sendSms(riderPhone, 'ride_complete', {
      fare: `$${(ride.fare_cents / 100).toFixed(2)}`,
    })
  }

  return NextResponse.json({ success: true, data: { completed: true } })
}
