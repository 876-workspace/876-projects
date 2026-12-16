import type { Metadata } from 'next'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { EMPTY_FLEET } from '@/features/fleet/fleet-data'
import { UsagePage } from '@/features/fleet/usage-page'
import { AGENTS_FLAG } from '@/lib/features'

export const metadata: Metadata = { title: 'Fleet usage' }

export default async function Page() {
  await requireAppAccess({
    module: 'usage-dashboards',
    permission: 'delivery.view',
    feature: AGENTS_FLAG,
  })
  const { orgId } = await requireProjectsContext()
  const result = await projects.delivery.fleet.retrieve(orgId)
  return (
    <UsagePage
      initialFleet={result.data ?? EMPTY_FLEET}
      initialError={Boolean(result.error)}
      generatedAt={Math.floor(Date.now() / 1000)}
    />
  )
}
