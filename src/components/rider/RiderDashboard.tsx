'use client'

import { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import type { RideType } from '@/types/database'
import type { RideResponse, RequestRideBody } from '@/types/api'
import { RideStatusCard } from './RideStatusCard'
import { BookingForm } from './BookingForm'

const PILOT_ZONE_ID = '00000000-0000-0000-0000-000000000001'
const PILOT_LAT = 30.2672
const PILOT_LNG = -97.7431
// Stripe PM placeholder for pilot — real PM collection is post-pilot
const PILOT_STRIPE_PM = 'pm_placeholder_pilot'

export function RiderDashboard() {
  const [pickup, setPickup] = useState('')
  const [dropoff, setDropoff] = useState('')
  const [rideType, setRideType] = useState<RideType>('on_demand')
  const [scheduledAt, setScheduledAt] = useState('')
  const [bidPrice, setBidPrice] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [currentRide, setCurrentRide] = useState<RideResponse | null>(null)
  const [cancelling, setCancelling] = useState(false)

  const fetchRideStatus = useCallback(async (rideId: string) => {
    try {
      const res = await fetch(`/api/rides/${rideId}`)
      if (!res.ok) return
      const json = await res.json()
      if (json.success && json.data) {
        setCurrentRide(json.data)
      }
    } catch {
      // silent — polling will retry
    }
  }, [])

  useEffect(() => {
    if (!currentRide) return
    const status = currentRide.ride.status
    if (status === 'completed' || status === 'cancelled') return

    const interval = setInterval(() => {
      fetchRideStatus(currentRide.ride.id)
    }, 5000)

    return () => clearInterval(interval)
  }, [currentRide, fetchRideStatus])

  async function handleRequestRide(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)

    const body: RequestRideBody = {
      zone_id: PILOT_ZONE_ID,
      pickup_lat: PILOT_LAT,
      pickup_lng: PILOT_LNG,
      dropoff_lat: PILOT_LAT,
      dropoff_lng: PILOT_LNG,
      pickup_address: pickup,
      dropoff_address: dropoff,
      type: rideType,
      stripe_payment_method_id: PILOT_STRIPE_PM,
      ...(rideType === 'scheduled' && scheduledAt ? { scheduled_at: new Date(scheduledAt).toISOString() } : {}),
      ...(rideType === 'bid' && bidPrice
        ? { bid_price_cents: Math.round(parseFloat(bidPrice) * 100) }
        : {}),
    }

    try {
      const res = await fetch('/api/rides', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const json = await res.json()

      if (!json.success || !json.data) {
        setError(json.error ?? 'Failed to request ride')
        return
      }

      setCurrentRide(json.data)
      setPickup('')
      setDropoff('')
      setBidPrice('')
      setScheduledAt('')
    } catch {
      setError('Network error — please try again')
    } finally {
      setLoading(false)
    }
  }

  async function handleCancel() {
    if (!currentRide) return
    setCancelling(true)
    try {
      const res = await fetch(`/api/rides/${currentRide.ride.id}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ride_id: currentRide.ride.id, reason: 'rider_cancelled' }),
      })
      const json = await res.json()
      if (json.success) {
        setCurrentRide(null)
      } else {
        setError(json.error ?? 'Could not cancel ride')
      }
    } catch {
      setError('Network error — please try again')
    } finally {
      setCancelling(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#0f0f0f] flex flex-col">
      {/* Header */}
      <header className="flex items-center justify-between px-5 py-4 border-b border-gray-800">
        <span className="text-[#f97316] font-black text-2xl tracking-tight">Fairide</span>
        <Link
          href="/driver"
          className="text-gray-400 text-sm font-medium hover:text-gray-200 transition-colors"
        >
          Drive →
        </Link>
      </header>

      {/* Main */}
      <main className="flex-1 px-5 py-6 space-y-5 max-w-md mx-auto w-full">
        {currentRide ? (
          <RideStatusCard
            currentRide={currentRide}
            onCancel={handleCancel}
            cancelling={cancelling}
          />
        ) : (
          <BookingForm
            pickup={pickup}
            dropoff={dropoff}
            rideType={rideType}
            scheduledAt={scheduledAt}
            bidPrice={bidPrice}
            loading={loading}
            error={error}
            onPickupChange={setPickup}
            onDropoffChange={setDropoff}
            onRideTypeChange={setRideType}
            onScheduledAtChange={setScheduledAt}
            onBidPriceChange={setBidPrice}
            onSubmit={handleRequestRide}
          />
        )}

        {error && currentRide && (
          <p className="text-red-400 text-sm">{error}</p>
        )}
      </main>

      {/* Footer */}
      <footer className="px-5 py-4 text-center border-t border-gray-800">
        <p className="text-gray-600 text-xs">10% platform fee • Driver-owned cooperative</p>
      </footer>
    </div>
  )
}
