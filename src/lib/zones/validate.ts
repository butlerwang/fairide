export interface LatLng {
  lat: number
  lng: number
}

export function latLngToWKT(point: LatLng): string {
  return `SRID=4326;POINT(${point.lng} ${point.lat})`
}

export function latLngToGeoJSON(point: LatLng): object {
  return { type: 'Point', coordinates: [point.lng, point.lat] }
}

export async function validateRidePoints(
  supabase: ReturnType<typeof import('../supabase/server').createSupabaseAdmin>,
  zoneId: string,
  pickup: LatLng,
  dropoff: LatLng
): Promise<{ valid: boolean; error?: string }> {
  const [pickupResult, dropoffResult] = await Promise.all([
    supabase.rpc('validate_zone_point', {
      p_point: latLngToWKT(pickup),
      p_zone_id: zoneId,
    }),
    supabase.rpc('validate_zone_point', {
      p_point: latLngToWKT(dropoff),
      p_zone_id: zoneId,
    }),
  ])

  if (pickupResult.error || !pickupResult.data) {
    return { valid: false, error: 'Pickup location is outside the service area' }
  }
  if (dropoffResult.error || !dropoffResult.data) {
    return { valid: false, error: 'Dropoff location is outside the service area' }
  }
  return { valid: true }
}

export async function calculateFare(
  supabase: ReturnType<typeof import('../supabase/server').createSupabaseAdmin>,
  pickup: LatLng,
  dropoff: LatLng
): Promise<number> {
  const { data, error } = await supabase.rpc('calculate_fare_cents', {
    p_pickup: latLngToWKT(pickup),
    p_dropoff: latLngToWKT(dropoff),
  })
  if (error || data === null) throw new Error('Failed to calculate fare')
  return data
}
