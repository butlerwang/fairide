'use client'

import { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import type { Ride, Driver } from '@/types/database'
import { ActiveRideCard } from './ActiveRideCard'
import { OpenBidsList } from './OpenBidsList'

const PILOT_ZONE_ID = '00000000-0000-0000-0000-000000000001'
const PILOT_LAT = 30.2672
const PILOT_LNG = -97.7431

interface DriverSessionData {
  isOnline: boolean
  currentRide: Ride | null
  openBids: Ride[]
  driver: Driver | null
}

export function DriverDashboard() {
  const [isOnline, setIsOnline] = useState(false)
  const [currentRide, setCurrentRide] = useState<Ride | null>(null)
  const [openBids, setOpenBids] = useState<Ride[]>([])
  const [driver, setDriver] = useState<Driver | null>(null)
  const [loading, setLoading] = useState(false)
  const [completing, setCompleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadSession = useCallback(async () => {
    try {
      const res = await fetch('/api/drivers/session')
      if (!res.ok) return
      const json = await res.json()
      if (!json.success || !json.data) return

      const data: DriverSessionData = json.data
      setIsOnline(data.isOnline)
      setCurrentRide(data.currentRide)
      setOpenBids(data.openBids ?? [])
      setDriver(data.driver)
    } catch {
      // silent
    }
  }, [])

  useEffect(() => {
    loadSession()
  }, [loadSession])

  useEffect(() => {
    if (!isOnline || currentRide) return

    const interval = setInterval(loadSession, 10000)
    return () => clearInterval(interval)
  }, [isOnline, currentRide, loadSession])

  async function handleToggleOnline() {
    setError(null)
    setLoading(true)

    try {
      const res = await fetch('/api/drivers/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          zone_id: PILOT_ZONE_ID,
          lat: PILOT_LAT,
          lng: PILOT_LNG,
          status: isOnline ? 'offline' : 'online',
        }),
      })
      const json = await res.json()
      if (!json.success) {
        setError(json.error ?? 'Failed to update status')
        return
      }
      setIsOnline(!isOnline)
    } catch {
      setError('Network error — please try again')
    } finally {
      setLoading(false)
    }
  }

  async function handleComplete() {
    if (!currentRide) return
    setCompleting(true)
    try {
      const res = await fetch(`/api/rides/${currentRide.id}/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ride_id: currentRide.id }),
      })
      const json = await res.json()
      if (json.success) {
        setCurrentRide(null)
        loadSession()
      } else {
        setError(json.error ?? 'Could not complete ride')
      }
    } catch {
      setError('Network error — please try again')
    } finally {
      setCompleting(false)
    }
  }

  function handleCounterBid(rideId: string) {
    // Counter bid UI is a post-pilot feature — placeholder alert for now
    alert(`Counter bid for ride ${rideId} — coming soon`)
  }

  return (
    <div className="min-h-screen bg-[#0f0f0f] flex flex-col">
      {/* Header */}
      <header className="flex items-center justify-between px-5 py-4 border-b border-gray-800">
        <span className="text-[#f97316] font-black text-2xl tracking-tight">
          Fairide <span className="text-gray-500 font-semibold text-lg">Driver</span>
        </span>
        <Link
          href="/"
          className="text-gray-400 text-sm font-medium hover:text-gray-200 transition-colors"
        >
          Ride →
        </Link>
      </header>

      {/* Main */}
      <main className="flex-1 px-5 py-6 space-y-5 max-w-md mx-auto w-full">
        {/* Online toggle */}
        <div className="flex flex-col items-center gap-3 py-4">
          <button
            onClick={handleToggleOnline}
            disabled={loading}
            className={`w-44 h-44 rounded-full text-xl font-black tracking-tight disabled:opacity-40 active:scale-95 transition-all shadow-lg ${
              isOnline
                ? 'bg-red-600 text-white shadow-red-600/30'
                : 'bg-green-600 text-white shadow-green-600/30'
            }`}
          >
            {loading ? '…' : isOnline ? 'Go Offline' : 'Go Online'}
          </button>
          <p className="text-gray-500 text-sm">
            {isOnline ? 'You are online' : 'You are offline'}
          </p>
        </div>

        {error && (
          <p className="text-red-400 text-sm">{error}</p>
        )}

        {/* Active ride */}
        {currentRide && (
          <ActiveRideCard
            ride={currentRide}
            onComplete={handleComplete}
            completing={completing}
          />
        )}

        {/* Waiting state */}
        {isOnline && !currentRide && (
          <div className="space-y-5">
            <div className="flex items-center gap-3 text-gray-400 text-sm">
              <span className="inline-block w-4 h-4 border-2 border-gray-500 border-t-[#f97316] rounded-full animate-spin" />
              Waiting for rides…
            </div>
            <OpenBidsList bids={openBids} onCounterBid={handleCounterBid} />
          </div>
        )}

        {/* Earnings */}
        {driver && (
          <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
            <h3 className="text-gray-400 text-xs font-medium uppercase tracking-wide mb-3">
              Your stats
            </h3>
            <div className="flex gap-6 text-sm">
              <div>
                <p className="text-gray-500 text-xs">Equity</p>
                <p className="text-white font-semibold mt-0.5">
                  {driver.equity_shares.toLocaleString()} shares
                </p>
              </div>
              <div>
                <p className="text-gray-500 text-xs">Rides</p>
                <p className="text-white font-semibold mt-0.5">
                  {driver.ride_count.toLocaleString()}
                </p>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="px-5 py-4 text-center border-t border-gray-800">
        <p className="text-gray-600 text-xs">10% platform fee goes to cooperative operations</p>
      </footer>
    </div>
  )
}
