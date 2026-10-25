import { redirect } from 'next/navigation'

import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata = { title: 'Goals' }

export default async function GoalsPage() {
  await requireAppAccess({ module: 'goals', permission: 'projects.view' })
  redirect('/goals')
}
