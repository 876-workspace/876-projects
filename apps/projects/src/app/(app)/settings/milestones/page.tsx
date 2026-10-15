import { redirect } from 'next/navigation'

import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata = { title: 'Milestones' }

export default async function MilestonesPage() {
  await requireAppAccess({ module: 'milestones', permission: 'projects.view' })
  redirect('/milestones')
}
