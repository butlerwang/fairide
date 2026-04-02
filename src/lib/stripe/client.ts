import Stripe from 'stripe'

let stripe: Stripe | null = null

export function getStripe(): Stripe {
  if (!stripe) {
    stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
      apiVersion: '2026-03-25.dahlia',
    })
  }
  return stripe
}

export const PLATFORM_FEE_PERCENT = 10
export const PRE_AUTH_AMOUNT_CENTS = 1500 // $15
export const MIN_CANCELLATION_FEE_CENTS = 200 // $2
export const DRIVER_CANCELLATION_PAYOUT_CENTS = 100 // $1
export const PLATFORM_RESERVE_CENTS = 5000 // $50

export async function createPreAuth(
  paymentMethodId: string,
  customerId: string,
  description: string
): Promise<Stripe.PaymentIntent> {
  return getStripe().paymentIntents.create({
    amount: PRE_AUTH_AMOUNT_CENTS,
    currency: 'usd',
    payment_method: paymentMethodId,
    customer: customerId,
    capture_method: 'manual',
    confirm: true,
    description,
    metadata: { type: 'ride_pre_auth' },
  })
}

export async function capturePayment(
  paymentIntentId: string,
  actualAmountCents: number
): Promise<Stripe.PaymentIntent> {
  return getStripe().paymentIntents.capture(paymentIntentId, {
    amount_to_capture: actualAmountCents,
  })
}

export async function releasePreAuth(paymentIntentId: string): Promise<void> {
  await getStripe().paymentIntents.cancel(paymentIntentId)
}

export async function transferToDriver(
  amountCents: number,
  driverStripeAccountId: string,
  rideId: string
): Promise<Stripe.Transfer> {
  return getStripe().transfers.create({
    amount: amountCents,
    currency: 'usd',
    destination: driverStripeAccountId,
    metadata: { ride_id: rideId },
  })
}

export async function chargeCancellationFee(
  paymentMethodId: string,
  customerId: string,
  rideId: string
): Promise<Stripe.PaymentIntent> {
  return getStripe().paymentIntents.create({
    amount: MIN_CANCELLATION_FEE_CENTS,
    currency: 'usd',
    payment_method: paymentMethodId,
    customer: customerId,
    capture_method: 'automatic',
    confirm: true,
    description: `Cancellation fee for ride ${rideId}`,
    metadata: { type: 'cancellation_fee', ride_id: rideId },
  })
}

export function verifyWebhookSignature(body: string, signature: string): Stripe.Event {
  return getStripe().webhooks.constructEvent(
    body,
    signature,
    process.env.STRIPE_WEBHOOK_SECRET!
  )
}
