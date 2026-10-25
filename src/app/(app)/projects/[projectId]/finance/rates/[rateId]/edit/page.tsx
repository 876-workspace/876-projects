import type { Metadata } from 'next'
import { redirect } from 'next/navigation'

import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Edit rate' }

type Props = { params: Promise<{ projectId: string; rateId: string }> }

/**
 * Superseded: money and rates live in Billing Projects now. Send editors to
 * the finance overview, which links to the linked Billing project.
 */
export default async function EditRatePage({ params }: Props) {
  await requireAppAccess({ module: 'project-finance', permission: 'projects.edit' })
  const { projectId } = await params
  redirect(`/projects/${encodeURIComponent(projectId)}/finance`)
}
