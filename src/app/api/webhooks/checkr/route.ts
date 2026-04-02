import crypto from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdmin } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const sig = req.headers.get('x-checkr-signature') ?? ''
    const rawBody = await req.text()

    const secret = process.env.CHECKR_WEBHOOK_SECRET
    if (!secret) {
      console.error('[Webhook/Checkr] CHECKR_WEBHOOK_SECRET is not set')
      return NextResponse.json({ error: 'Server misconfiguration' }, { status: 500 })
    }

    const expected = crypto
      .createHmac('sha256', secret)
      .update(rawBody)
      .digest('hex')

    if (sig !== expected) {
      return NextResponse.json({ error: 'Invalid signature' }, { status: 401 })
    }

    let event: { type: string; data: { object: { id: string; status: string } } }
    try {
      event = JSON.parse(rawBody)
    } catch (parseErr) {
      console.error('[Webhook/Checkr] Failed to parse body:', parseErr)
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
    }

    const admin = createSupabaseAdmin()

    if (event.type === 'report.completed') {
      const reportId = event.data.object.id
      const reportStatus = event.data.object.status
      const driverStatus = reportStatus === 'clear' ? 'active' : 'suspended'

      const { error: updateError } = await admin
        .from('drivers')
        .update({ status: driverStatus })
        .eq('checkr_report_id', reportId)

      if (updateError) {
        console.error('[Webhook/Checkr] Failed to update driver status for report', reportId, ':', updateError)
        return NextResponse.json({ error: 'Failed to update driver' }, { status: 500 })
      }

      console.log(`[Webhook/Checkr] report.completed: report=${reportId} status=${reportStatus} → driver=${driverStatus}`)
    } else if (event.type === 'report.suspended') {
      const reportId = event.data.object.id

      const { error: updateError } = await admin
        .from('drivers')
        .update({ status: 'suspended' })
        .eq('checkr_report_id', reportId)

      if (updateError) {
        console.error('[Webhook/Checkr] Failed to suspend driver for report', reportId, ':', updateError)
        return NextResponse.json({ error: 'Failed to suspend driver' }, { status: 500 })
      }

      console.log(`[Webhook/Checkr] report.suspended: report=${reportId} → driver=suspended`)
    } else {
      console.log(`[Webhook/Checkr] Unhandled event type: ${event.type}`)
    }

    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('[Webhook/Checkr] Unhandled error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
