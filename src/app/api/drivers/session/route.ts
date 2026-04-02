import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createSupabaseServer, createSupabaseAdmin } from '@/lib/supabase/server'
import type { ApiResponse } from '@/types/api'
import type { Driver, Ride } from '@/types/database'

interface DriverDashboardData {
  isOnline: boolean
  currentRide: Ride | null
  openBids: Ride[]
  driver: Driver | null
}

const SessionUpsertSchema = z.object({
  zone_id: z.string().uuid(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  status: z.enum(['online', 'offline']),
})

// GET /api/drivers/session — get enriched dashboard data for driver UI
export async function GET(
  _req: NextRequest
): Promise<NextResponse<ApiResponse<DriverDashboardData>>> {
  try {
    const supabase = await createSupabaseServer()
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json({ success: false, data: null, error: 'Unauthorized' }, { status: 401 })
    }

    const admin = createSupabaseAdmin()

    // Fetch full driver record
    const { data: driver } = await admin
      .from('drivers')
      .select('*')
      .eq('user_id', user.id)
      .single()

    if (!driver || driver.status !== 'active') {
      return NextResponse.json({ success: false, data: null, error: 'Driver not active' }, { status: 403 })
    }

    const { data: session, error: sessionError } = await admin
      .from('driver_sessions')
      .select('*')
      .eq('driver_id', user.id)
      .order('updated_at', { ascending: false })
      .limit(1)
      .single()

    if (sessionError && sessionError.code !== 'PGRST116') {
      // PGRST116 = no rows found — that's fine, driver just hasn't gone online yet
      console.error('[API] Failed to fetch driver session:', sessionError)
      return NextResponse.json({ success: false, data: null, error: 'Failed to fetch session' }, { status: 500 })
    }

    const isOnline = session?.status === 'online' || session?.status === 'notified' || session?.status === 'on_ride'

    // Fetch current active ride (on_ride or accepted/dispatching for this driver)
    let currentRide: Ride | null = null
    if (session && (session.status === 'on_ride' || session.status === 'notified')) {
      const { data: ride } = await admin
        .from('rides')
        .select('*')
        .eq('driver_id', user.id)
        .in('status', ['dispatching', 'accepted', 'in_progress'])
        .order('updated_at', { ascending: false })
        .limit(1)
        .single()
      currentRide = ride ?? null
    }

    // Fetch open bid rides in this driver's zone
    let openBids: Ride[] = []
    if (session?.zone_id && isOnline && !currentRide) {
      const { data: bids } = await admin
        .from('rides')
        .select('*')
        .eq('zone_id', session.zone_id)
        .eq('status', 'open')
        .eq('type', 'bid')
        .gt('bid_window_end', new Date().toISOString())
        .order('created_at', { ascending: false })
        .limit(20)
      openBids = bids ?? []
    }

    return NextResponse.json({
      success: true,
      data: { isOnline, currentRide, openBids, driver: driver as Driver },
    })
  } catch (err) {
    console.error('[API] GET /api/drivers/session error:', err)
    return NextResponse.json({ success: false, data: null, error: 'Internal server error' }, { status: 500 })
  }
}

// POST /api/drivers/session — go online / update location
export async function POST(
  req: NextRequest
): Promise<NextResponse<ApiResponse<{ session: unknown }>>> {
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

    const body = await req.json()
    const parsed = SessionUpsertSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, data: null, error: parsed.error.issues[0]?.message ?? "Validation error" },
        { status: 400 }
      )
    }

    const { zone_id, lat, lng, status } = parsed.data
    const now = new Date().toISOString()

    const { data: session, error: upsertError } = await admin
      .from('driver_sessions')
      .upsert(
        {
          driver_id: user.id,
          zone_id,
          status,
          last_location: `SRID=4326;POINT(${lng} ${lat})`,
          updated_at: now,
        },
        { onConflict: 'driver_id' }
      )
      .select()
      .single()

    if (upsertError || !session) {
      console.error('[API] Failed to upsert driver session:', upsertError)
      return NextResponse.json({ success: false, data: null, error: 'Failed to update session' }, { status: 500 })
    }

    return NextResponse.json({ success: true, data: { session } })
  } catch (err) {
    console.error('[API] POST /api/drivers/session error:', err)
    return NextResponse.json({ success: false, data: null, error: 'Internal server error' }, { status: 500 })
  }
}
