'use client'

import type { RideType } from '@/types/database'

interface Props {
  pickup: string
  dropoff: string
  rideType: RideType
  scheduledAt: string
  bidPrice: string
  loading: boolean
  error: string | null
  onPickupChange: (v: string) => void
  onDropoffChange: (v: string) => void
  onRideTypeChange: (v: RideType) => void
  onScheduledAtChange: (v: string) => void
  onBidPriceChange: (v: string) => void
  onSubmit: (e: React.FormEvent) => void
}

const TABS: { type: RideType; label: string }[] = [
  { type: 'on_demand', label: 'Now' },
  { type: 'scheduled', label: 'Schedule' },
  { type: 'bid', label: 'Name Price' },
]

export function BookingForm({
  pickup, dropoff, rideType, scheduledAt, bidPrice,
  loading, error,
  onPickupChange, onDropoffChange, onRideTypeChange,
  onScheduledAtChange, onBidPriceChange, onSubmit,
}: Props) {
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="space-y-3">
        <input
          type="text"
          placeholder="Pickup address"
          value={pickup}
          onChange={(e) => onPickupChange(e.target.value)}
          required
          className="w-full bg-gray-900 border border-gray-700 rounded-lg px-4 py-3 text-white placeholder-gray-600 text-sm focus:outline-none focus:border-[#f97316] transition-colors"
        />
        <input
          type="text"
          placeholder="Dropoff address"
          value={dropoff}
          onChange={(e) => onDropoffChange(e.target.value)}
          required
          className="w-full bg-gray-900 border border-gray-700 rounded-lg px-4 py-3 text-white placeholder-gray-600 text-sm focus:outline-none focus:border-[#f97316] transition-colors"
        />
      </div>

      {/* Ride type tabs */}
      <div className="flex bg-gray-900 border border-gray-800 rounded-lg p-1 gap-1">
        {TABS.map((tab) => (
          <button
            key={tab.type}
            type="button"
            onClick={() => onRideTypeChange(tab.type)}
            className={`flex-1 py-2 text-sm font-medium rounded-md transition-colors ${
              rideType === tab.type
                ? 'bg-[#f97316] text-white'
                : 'text-gray-400 hover:text-gray-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {rideType === 'scheduled' && (
        <input
          type="datetime-local"
          value={scheduledAt}
          onChange={(e) => onScheduledAtChange(e.target.value)}
          required
          className="w-full bg-gray-900 border border-gray-700 rounded-lg px-4 py-3 text-white text-sm focus:outline-none focus:border-[#f97316] transition-colors"
        />
      )}

      {rideType === 'bid' && (
        <div className="relative">
          <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 text-sm">$</span>
          <input
            type="number"
            min="1"
            step="0.01"
            placeholder="Your price"
            value={bidPrice}
            onChange={(e) => onBidPriceChange(e.target.value)}
            required
            className="w-full bg-gray-900 border border-gray-700 rounded-lg pl-8 pr-4 py-3 text-white placeholder-gray-600 text-sm focus:outline-none focus:border-[#f97316] transition-colors"
          />
        </div>
      )}

      <div className="flex items-center justify-between text-sm text-gray-500">
        <span>Fare estimate</span>
        <span className="text-gray-300 font-medium">~$8–15</span>
      </div>

      {error && (
        <p className="text-red-400 text-sm">{error}</p>
      )}

      <button
        type="submit"
        disabled={loading}
        className="w-full bg-[#f97316] text-white font-semibold py-3.5 rounded-lg text-base disabled:opacity-40 disabled:cursor-not-allowed active:scale-95 transition-transform"
      >
        {loading ? 'Requesting…' : 'Request Ride'}
      </button>
    </form>
  )
}
