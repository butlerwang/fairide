import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer, createSupabaseAdmin } from '@/lib/supabase/server'
import { sendSms } from '@/lib/twilio/sms'
import type { ApiResponse } from '@/types/api'

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse<ApiResponse<{ accepted: boolean }>>> {
  const { id: rideId } = await params

  const supabase = await createSupabaseServer()
  const { data: { user }, error: authError } = await supabase.auth.getUser()

  if (authError || !user) {
    return NextResponse.json({ success: false, data: null, error: 'Unauthorized' }, { status: 401 })
  }

  const admin = createSupabaseAdmin()

  // Verify user is a driver
  const { data: driver } = await admin
    .from('drivers')
    .select('status')
    .eq('user_id', user.id)
    .single()

  if (!driver || driver.status !== 'active') {
    return NextResponse.json({ success: false, data: null, error: 'Driver not active' }, { status: 403 })
  }

  // Get the ride
  const { data: ride } = await admin
    .from('rides')
    .select('*, users!rider_id(phone)')
    .eq('id', rideId)
    .single()

  if (!ride) {
    return NextResponse.json({ success: false, data: null, error: 'Ride not found' }, { status: 404 })
  }

  if (ride.status !== 'dispatching') {
    return NextResponse.json(
      { success: false, data: null, error: 'Ride is no longer available' },
      { status: 409 }
    )
  }

  // Update ride to accepted
  const { error: updateError } = await admin
    .from('rides')
    .update({
      status: 'accepted',
      driver_id: user.id,
      accepted_at: new Date().toISOString(),
    })
    .eq('id', rideId)
    .eq('status', 'dispatching')  // Atomic check

  if (updateError) {
    return NextResponse.json({ success: false, data: null, error: 'Failed to accept ride' }, { status: 500 })
  }

  // Update driver session
  await admin
    .from('driver_sessions')
    .update({
      status: 'on_ride',
      updated_at: new Date().toISOString(),
    })
    .eq('driver_id', user.id)

  // Mark dispatch attempt as accepted
  await admin
    .from('dispatch_attempts')
    .update({ response: 'accepted', responded_at: new Date().toISOString() })
    .eq('ride_id', rideId)
    .eq('driver_id', user.id)

  // Notify rider
  const riderPhone = (ride.users as { phone: string } | null)?.phone
  if (riderPhone) {
    const { data: driverUser } = await admin
      .from('users')
      .select('phone')
      .eq('id', user.id)
      .single()

    await sendSms(riderPhone, 'ride_accepted', {
      eta: '5',  // TODO: calculate actual ETA
      driver_name: driverUser?.phone ?? 'Your driver',
    })
  }

  return NextResponse.json({ success: true, data: { accepted: true } })
}
