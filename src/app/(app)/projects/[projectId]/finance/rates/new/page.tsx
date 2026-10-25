import type { Metadata } from 'next'
import { redirect } from 'next/navigation'

import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'New rate' }

type Props = { params: Promise<{ projectId: string }> }

/**
 * Superseded: money and rates live in Billing Projects now. Rates created
 * here would never price anything, so send editors to the finance overview,
 * which links to the linked Billing project.
 */
export default async function NewRatePage({ params }: Props) {
  await requireAppAccess({ module: 'project-finance', permission: 'projects.edit' })
  const { projectId } = await params
  redirect(`/projects/${encodeURIComponent(projectId)}/finance`)
}
