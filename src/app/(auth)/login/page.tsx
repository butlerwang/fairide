'use client'

import { useState } from 'react'
import { createSupabaseBrowser } from '@/lib/supabase/client'

type Step = 'phone' | 'otp'

export default function LoginPage() {
  const [phone, setPhone] = useState('')
  const [otp, setOtp] = useState('')
  const [step, setStep] = useState<Step>('phone')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const supabase = createSupabaseBrowser()

  function formatPhone(raw: string): string {
    const digits = raw.replace(/\D/g, '')
    if (digits.length <= 3) return digits
    if (digits.length <= 6) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6, 10)}`
  }

  function toE164(formatted: string): string {
    const digits = formatted.replace(/\D/g, '')
    return digits.startsWith('1') ? `+${digits}` : `+1${digits}`
  }

  async function handleSendCode(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)

    const { error: supaError } = await supabase.auth.signInWithOtp({
      phone: toE164(phone),
    })

    setLoading(false)

    if (supaError) {
      setError(supaError.message)
      return
    }

    setStep('otp')
  }

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)

    const { error: supaError } = await supabase.auth.verifyOtp({
      phone: toE164(phone),
      token: otp,
      type: 'sms',
    })

    setLoading(false)

    if (supaError) {
      setError(supaError.message)
      return
    }

    window.location.href = '/'
  }

  return (
    <div className="min-h-screen bg-[#0f0f0f] flex items-center justify-center px-4">
      <div className="w-full max-w-sm">
        {step === 'phone' ? (
          <form onSubmit={handleSendCode} className="space-y-6">
            <div className="text-center">
              <h1 className="text-4xl font-black text-[#f97316] tracking-tight">
                Fairide
              </h1>
              <p className="mt-2 text-gray-400 text-sm">
                Rides for the working class
              </p>
            </div>

            <div className="space-y-3">
              <label
                htmlFor="phone"
                className="block text-sm font-medium text-gray-300"
              >
                Phone number
              </label>
              <input
                id="phone"
                type="tel"
                inputMode="numeric"
                placeholder="(512) 555-0100"
                value={phone}
                onChange={(e) => setPhone(formatPhone(e.target.value))}
                required
                className="w-full bg-gray-900 border border-gray-700 rounded-lg px-4 py-3 text-white placeholder-gray-600 text-lg focus:outline-none focus:border-[#f97316] transition-colors"
              />
            </div>

            {error && (
              <p className="text-red-400 text-sm">{error}</p>
            )}

            <button
              type="submit"
              disabled={loading || phone.replace(/\D/g, '').length < 10}
              className="w-full bg-[#f97316] text-white font-semibold py-3 rounded-lg text-base disabled:opacity-40 disabled:cursor-not-allowed active:scale-95 transition-transform"
            >
              {loading ? 'Sending…' : 'Send Code'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerify} className="space-y-6">
            <div className="text-center">
              <h1 className="text-4xl font-black text-[#f97316] tracking-tight">
                Fairide
              </h1>
              <p className="mt-2 text-gray-400 text-sm">
                Enter the code sent to {phone}
              </p>
            </div>

            <div className="space-y-3">
              <label
                htmlFor="otp"
                className="block text-sm font-medium text-gray-300"
              >
                6-digit code
              </label>
              <input
                id="otp"
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="123456"
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                required
                autoFocus
                className="w-full bg-gray-900 border border-gray-700 rounded-lg px-4 py-3 text-white placeholder-gray-600 text-2xl tracking-widest text-center focus:outline-none focus:border-[#f97316] transition-colors"
              />
            </div>

            {error && (
              <p className="text-red-400 text-sm">{error}</p>
            )}

            <button
              type="submit"
              disabled={loading || otp.length !== 6}
              className="w-full bg-[#f97316] text-white font-semibold py-3 rounded-lg text-base disabled:opacity-40 disabled:cursor-not-allowed active:scale-95 transition-transform"
            >
              {loading ? 'Verifying…' : 'Verify'}
            </button>

            <button
              type="button"
              onClick={() => { setStep('phone'); setError(null); setOtp('') }}
              className="w-full text-gray-500 text-sm hover:text-gray-300 transition-colors"
            >
              ← Back
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
