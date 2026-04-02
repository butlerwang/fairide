import { describe, it, expect, vi, beforeEach } from 'vitest'
import { latLngToWKT, latLngToGeoJSON, validateRidePoints, calculateFare } from '@/lib/zones/validate'

describe('latLngToWKT', () => {
  it('formats coordinates as PostGIS WKT', () => {
    expect(latLngToWKT({ lat: 30.27, lng: -97.74 })).toBe('SRID=4326;POINT(-97.74 30.27)')
  })

  it('handles negative coordinates', () => {
    expect(latLngToWKT({ lat: -33.86, lng: 151.20 })).toBe('SRID=4326;POINT(151.2 -33.86)')
  })
})

describe('latLngToGeoJSON', () => {
  it('returns GeoJSON Point', () => {
    const result = latLngToGeoJSON({ lat: 30.27, lng: -97.74 })
    expect(result).toEqual({ type: 'Point', coordinates: [-97.74, 30.27] })
  })
})

describe('validateRidePoints', () => {
  const mockAdmin = {
    rpc: vi.fn(),
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns valid when both points are in zone', async () => {
    mockAdmin.rpc.mockResolvedValue({ data: true, error: null })
    const result = await validateRidePoints(
      mockAdmin as never,
      'zone-id',
      { lat: 30.27, lng: -97.74 },
      { lat: 30.28, lng: -97.73 }
    )
    expect(result.valid).toBe(true)
    expect(mockAdmin.rpc).toHaveBeenCalledTimes(2)
  })

  it('returns invalid when pickup is outside zone', async () => {
    mockAdmin.rpc
      .mockResolvedValueOnce({ data: false, error: null }) // pickup fails
      .mockResolvedValueOnce({ data: true, error: null })  // dropoff passes
    const result = await validateRidePoints(
      mockAdmin as never,
      'zone-id',
      { lat: 40.0, lng: -100.0 },
      { lat: 30.28, lng: -97.73 }
    )
    expect(result.valid).toBe(false)
    expect(result.error).toContain('Pickup')
  })

  it('returns invalid when dropoff is outside zone', async () => {
    mockAdmin.rpc
      .mockResolvedValueOnce({ data: true, error: null })  // pickup passes
      .mockResolvedValueOnce({ data: false, error: null }) // dropoff fails
    const result = await validateRidePoints(
      mockAdmin as never,
      'zone-id',
      { lat: 30.27, lng: -97.74 },
      { lat: 40.0, lng: -100.0 }
    )
    expect(result.valid).toBe(false)
    expect(result.error).toContain('Dropoff')
  })
})

describe('calculateFare', () => {
  const mockAdmin = {
    rpc: vi.fn(),
  }

  it('returns fare from PostGIS function', async () => {
    mockAdmin.rpc.mockResolvedValue({ data: 763, error: null })
    const fare = await calculateFare(
      mockAdmin as never,
      { lat: 30.27, lng: -97.74 },
      { lat: 30.29, lng: -97.72 }
    )
    expect(fare).toBe(763)
  })

  it('throws when RPC fails', async () => {
    mockAdmin.rpc.mockResolvedValue({ data: null, error: new Error('RPC failed') })
    await expect(
      calculateFare(mockAdmin as never, { lat: 30.27, lng: -97.74 }, { lat: 30.29, lng: -97.72 })
    ).rejects.toThrow('Failed to calculate fare')
  })
})
