import { api } from '../../lib/api'
import { DashboardClient } from '../../components/admin/dashboard-client'

async function fetchWithBootstrap(path: string) {
  try {
    return await api<any>(path, { headers: process.env.TERRY_BOOTSTRAP_TOKEN ? { Authorization: `Bearer ${process.env.TERRY_BOOTSTRAP_TOKEN}` } : undefined })
  } catch {
    return null
  }
}

export default async function AdminPage() {
  const [dashboard, items] = await Promise.all([
    fetchWithBootstrap('/api/admin/dashboard'),
    fetchWithBootstrap('/api/items')
  ])

  return <DashboardClient initialDashboard={dashboard} initialItems={items || []} />
}
