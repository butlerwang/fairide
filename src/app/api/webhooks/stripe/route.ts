import { NextRequest, NextResponse } from 'next/server'
import Stripe from 'stripe'
import { verifyWebhookSignature } from '@/lib/stripe/client'
import { createSupabaseAdmin } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const rawBody = await req.text()
    const sig = req.headers.get('stripe-signature') ?? ''

    let event: Stripe.Event
    try {
      event = verifyWebhookSignature(rawBody, sig)
    } catch (verifyErr) {
      console.error('[Webhook/Stripe] Signature verification failed:', verifyErr)
      return NextResponse.json({ error: 'Invalid signature' }, { status: 401 })
    }

    const admin = createSupabaseAdmin()

    if (event.type === 'payment_intent.payment_failed') {
      const paymentIntent = event.data.object as Stripe.PaymentIntent
      const intentId = paymentIntent.id

      console.error('[Webhook/Stripe] payment_intent.payment_failed:', intentId)

      const { error: updateError } = await admin
        .from('payments')
        .update({ status: 'failed' })
        .eq('stripe_payment_intent_id', intentId)

      if (updateError) {
        console.error('[Webhook/Stripe] Failed to update payment status for intent', intentId, ':', updateError)
        // Still return 200 — Stripe must not retry for our DB issues
      }
    } else if (event.type === 'account.updated') {
      const account = event.data.object as Stripe.Account
      const accountId = account.id
      const chargesEnabled = account.charges_enabled

      if (chargesEnabled) {
        console.log(`[Webhook/Stripe] account.updated: ${accountId} charges_enabled=true`)
      }
    } else {
      console.log(`[Webhook/Stripe] Unhandled event type: ${event.type}`)
    }

    // Always return 200 so Stripe stops retrying
    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('[Webhook/Stripe] Unhandled error:', err)
    // Still 200 — we don't want Stripe to retry on our unhandled errors
    return NextResponse.json({ success: true })
  }
}
