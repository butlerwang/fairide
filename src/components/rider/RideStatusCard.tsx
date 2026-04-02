'use client'

import type { RideResponse } from '@/types/api'
import type { RideStatus } from '@/types/database'

const STATUS_LABELS: Record<RideStatus, string> = {
  requested: 'Requested',
  confirmed: 'Confirmed',
  pre_dispatch: 'Preparing',
  dispatching: 'Finding driver',
  accepted: 'Driver en route',
  in_progress: 'In progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
  open: 'Open',
  countered: 'Countered',
  expired: 'Expired',
}

function statusColor(status: RideStatus): string {
  if (status === 'dispatching' || status === 'requested' || status === 'confirmed' || status === 'pre_dispatch') {
    return 'bg-orange-500/20 text-orange-400 border-orange-500/30'
  }
  if (status === 'accepted' || status === 'in_progress') {
    return 'bg-green-500/20 text-green-400 border-green-500/30'
  }
  return 'bg-gray-700/40 text-gray-400 border-gray-600/30'
}

interface Props {
  currentRide: RideResponse
  onCancel: () => void
  cancelling: boolean
}

export function RideStatusCard({ currentRide, onCancel, cancelling }: Props) {
  const { ride, fare_cents, driver_eta_minutes } = currentRide
  const fare = (fare_cents / 100).toFixed(2)

  return (
    <div className="bg-gray-900 border border-gray-800 rounded-xl p-5 space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-white font-semibold text-base">Active Ride</h2>
        <span className={`text-xs font-medium px-2.5 py-1 rounded-full border ${statusColor(ride.status)}`}>
          {STATUS_LABELS[ride.status]}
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
        <div>
          <span className="text-[#f97316] text-xl font-bold">${fare}</span>
          {driver_eta_minutes != null && ride.status === 'accepted' && (
            <span className="ml-2 text-gray-400 text-xs">~{driver_eta_minutes} min away</span>
          )}
        </div>
        {ride.status !== 'completed' && ride.status !== 'cancelled' && (
          <button
            onClick={onCancel}
            disabled={cancelling}
            className="text-red-400 text-sm font-medium hover:text-red-300 disabled:opacity-40 transition-colors"
          >
            {cancelling ? 'Cancelling…' : 'Cancel'}
          </button>
        )}
      </div>
    </div>
  )
}
