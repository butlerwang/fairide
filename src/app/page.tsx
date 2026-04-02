import { redirect } from 'next/navigation'
import { createSupabaseServer } from '@/lib/supabase/server'
import { RiderDashboard } from '@/components/rider/RiderDashboard'

export default async function RootPage() {
  const supabase = await createSupabaseServer()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    redirect('/login')
  }

  return <RiderDashboard />
}
