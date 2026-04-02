'use client'

import type { Ride } from '@/types/database'

interface Props {
  ride: Ride
  onComplete: () => void
  completing: boolean
}

export function ActiveRideCard({ ride, onComplete, completing }: Props) {
  const fare = ride.fare_cents != null
    ? `$${(ride.fare_cents / 100).toFixed(2)}`
    : 'Calculating…'

  return (
    <div className="bg-gray-900 border border-green-500/30 rounded-xl p-5 space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-white font-semibold">Active Ride</h2>
        <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-green-500/20 text-green-400 border border-green-500/30">
          {ride.status === 'accepted' ? 'Picking up' : 'In progress'}
        </span>
      </div>

      <div className="space-y-2 text-sm">
        <div className="flex gap-3">
          <span className="text-gray-500 w-14 shrink-0">Pickup</span>
          <span className="text-gray-200">{ride.pickup_address ?? 'Unknown'}</span>
        </div>
        <div className="flex gap-3">
          <span className="text-gray-500 w-14 shrink-0">Dropoff</span>
          <span className="text-gray-200">{ride.dropoff_address ?? 'Unknown'}</span>
        </div>
      </div>

      <div className="flex items-center justify-between pt-1 border-t border-gray-800">
        <span className="text-[#f97316] text-xl font-bold">{fare}</span>
        <button
          onClick={onComplete}
          disabled={completing}
          className="bg-green-600 text-white text-sm font-semibold px-5 py-2 rounded-lg disabled:opacity-40 active:scale-95 transition-transform"
        >
          {completing ? 'Completing…' : 'Complete Ride'}
        </button>
      </div>
    </div>
  )
}
