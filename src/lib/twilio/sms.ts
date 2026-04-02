import twilio from 'twilio'

let twilioClient: ReturnType<typeof twilio> | null = null

function getTwilioClient() {
  if (!twilioClient) {
    twilioClient = twilio(
      process.env.TWILIO_ACCOUNT_SID!,
      process.env.TWILIO_AUTH_TOKEN!
    )
  }
  return twilioClient
}

export type SmsEvent =
  | 'ride_request'            // to driver
  | 'ride_accepted'           // to rider
  | 'driver_en_route'         // to rider
  | 'ride_complete'           // to both
  | 'no_drivers'              // to rider
  | 'payment_failed'          // to rider
  | 'bid_countered'           // to rider
  | 'bid_accepted'            // to driver
  | 'pre_auth_failed'         // to rider (scheduled)
  | 'ride_cancelled_by_rider' // to driver
  | 'ride_cancelled_by_driver' // to rider

const SMS_TEMPLATES: Record<SmsEvent, (params: Record<string, string>) => string> = {
  ride_request: (p) => `Fairide: New ride request. Pickup: ${p.pickup}. ${p.fare}. You have 30 seconds to accept. Reply ACCEPT or DECLINE.`,
  ride_accepted: (p) => `Fairide: Your driver is on the way! ETA ~${p.eta} min. Driver: ${p.driver_name}`,
  driver_en_route: (p) => `Fairide: Your driver is ${p.minutes} min away.`,
  ride_complete: (p) => `Fairide: Ride complete. Fare: ${p.fare}. Thanks for riding with Fairide!`,
  no_drivers: (_) => `Fairide: No drivers available right now. Try again in a few minutes.`,
  payment_failed: (_) => `Fairide: Your payment failed. Please update your card at ${process.env.NEXT_PUBLIC_APP_URL}/account`,
  bid_countered: (p) => `Fairide: A driver countered your bid at ${p.amount}. You have 5 minutes to accept.`,
  pre_auth_failed: (_) => `Fairide: We couldn't pre-authorize your card for your upcoming scheduled ride. Please update your payment at ${process.env.NEXT_PUBLIC_APP_URL}/account`,
  bid_accepted: (_) => `Fairide: Your bid was accepted! Head to the pickup location now.`,
  ride_cancelled_by_rider: (_) => `Fairide: Your rider cancelled the trip. You are now available for new rides.`,
  ride_cancelled_by_driver: (_) => `Fairide: Your driver cancelled. We'll find you a new one — please re-request your ride.`,
}

export async function sendSms(
  to: string,
  event: SmsEvent,
  params: Record<string, string> = {}
): Promise<void> {
  const body = SMS_TEMPLATES[event](params)
  try {
    await getTwilioClient().messages.create({
      body,
      from: process.env.TWILIO_PHONE_NUMBER!,
      to,
    })
  } catch (err) {
    // SMS is best-effort — log but don't throw
    console.error(`[SMS] Failed to send ${event} to ${to}:`, err)
  }
}
