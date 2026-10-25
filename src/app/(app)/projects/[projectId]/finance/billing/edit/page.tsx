import type { Metadata } from 'next'
import { redirect } from 'next/navigation'

import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Edit billing' }

type Props = { params: Promise<{ projectId: string }> }

/**
 * Superseded: ProjectBilling is read from the Billing projection on the
 * finance overview now. Send editors there, where Invoice/Books links live.
 */
export default async function EditBillingPage({ params }: Props) {
  await requireAppAccess({ module: 'project-finance', permission: 'projects.edit' })
  const { projectId } = await params
  redirect(`/projects/${encodeURIComponent(projectId)}/finance`)
}
