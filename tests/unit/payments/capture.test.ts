import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockSupabase = {
  from: vi.fn().mockReturnThis(),
  select: vi.fn().mockReturnThis(),
  update: vi.fn().mockReturnThis(),
  insert: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  rpc: vi.fn(),
  single: vi.fn(),
}

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseAdmin: () => mockSupabase,
}))

vi.mock('@/lib/stripe/client', () => ({
  capturePayment: vi.fn(),
  transferToDriver: vi.fn(),
  PLATFORM_FEE_PERCENT: 10,
  PLATFORM_RESERVE_CENTS: 5000,
}))

vi.mock('@/lib/twilio/sms', () => ({
  sendSms: vi.fn().mockResolvedValue(undefined),
}))

import { captureRidePayment } from '@/lib/payments/capture'
import { capturePayment, transferToDriver } from '@/lib/stripe/client'

describe('captureRidePayment', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockSupabase.from.mockReturnValue(mockSupabase)
    mockSupabase.select.mockReturnValue(mockSupabase)
    mockSupabase.update.mockReturnValue(mockSupabase)
    mockSupabase.eq.mockReturnValue(mockSupabase)
  })

  it('captures payment and transfers to driver on success', async () => {
    mockSupabase.single
      .mockResolvedValueOnce({ data: { fare_cents: 700, driver_id: 'driver-1', users: { phone: '+1555' } }, error: null })
      .mockResolvedValueOnce({ data: { id: 'pay-1', stripe_payment_intent_id: 'pi_test' }, error: null })
      .mockResolvedValueOnce({ data: { stripe_account_id: 'acct_test', user_id: 'driver-1' }, error: null })

    vi.mocked(capturePayment).mockResolvedValue({ id: 'pi_test' } as never)
    vi.mocked(transferToDriver).mockResolvedValue({ id: 'tr_test' } as never)

    const result = await captureRidePayment('ride-1')
    expect(result.success).toBe(true)
    expect(capturePayment).toHaveBeenCalledWith('pi_test', 700)
    expect(transferToDriver).toHaveBeenCalledWith(630, 'acct_test', 'ride-1')
  })

  it('initiates recovery when capture fails', async () => {
    mockSupabase.single
      .mockResolvedValueOnce({ data: { fare_cents: 700, driver_id: 'driver-1', users: { phone: '+1555' } }, error: null })
      .mockResolvedValueOnce({ data: { id: 'pay-1', stripe_payment_intent_id: 'pi_test' }, error: null })
      .mockResolvedValueOnce({ data: { stripe_account_id: 'acct_test', user_id: 'driver-1' }, error: null })

    vi.mocked(capturePayment).mockRejectedValue(new Error('Card declined'))
    vi.mocked(transferToDriver).mockResolvedValue({ id: 'tr_reserve' } as never)

    const result = await captureRidePayment('ride-1')
    expect(result.success).toBe(false)
    expect(result.error).toContain('recovery')
    // Driver should still get paid from reserve
    expect(transferToDriver).toHaveBeenCalledWith(630, 'acct_test', 'ride-1')
  })

  it('returns error when ride not found', async () => {
    mockSupabase.single.mockResolvedValueOnce({ data: null, error: new Error('Not found') })
    const result = await captureRidePayment('nonexistent')
    expect(result.success).toBe(false)
  })
})
