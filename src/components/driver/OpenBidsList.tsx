'use client'

import type { Ride } from '@/types/database'

interface Props {
  bids: Ride[]
  onCounterBid: (rideId: string) => void
}

export function OpenBidsList({ bids, onCounterBid }: Props) {
  if (bids.length === 0) return null

  return (
    <div className="space-y-3">
      <h3 className="text-gray-400 text-sm font-medium uppercase tracking-wide">
        Open Bids
      </h3>
      {bids.map((ride) => {
        const price = ride.bid_price_cents != null
          ? `$${(ride.bid_price_cents / 100).toFixed(2)}`
          : 'No price set'

        return (
          <div
            key={ride.id}
            className="bg-gray-900 border border-gray-800 rounded-xl p-4 flex items-center justify-between gap-4"
          >
            <div className="flex-1 min-w-0 space-y-1 text-sm">
              <p className="text-gray-200 truncate">{ride.pickup_address ?? 'Unknown pickup'}</p>
              <p className="text-gray-500 truncate">{ride.dropoff_address ?? 'Unknown dropoff'}</p>
            </div>
            <div className="flex flex-col items-end gap-2 shrink-0">
              <span className="text-[#f97316] font-bold text-base">{price}</span>
              <button
                onClick={() => onCounterBid(ride.id)}
                className="text-xs font-medium text-gray-400 border border-gray-700 px-3 py-1.5 rounded-lg hover:border-[#f97316] hover:text-[#f97316] transition-colors"
              >
                Counter
              </button>
            </div>
          </div>
        )
      })}
    </div>
  )
}
