import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { toUiMetricsSummary } from '@/lib/integration-mappers'
import { integration } from '@/lib/clients/integration'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { ProjectsMetricsSummaryPanel } from './_components/metrics-summary-panel.js'

export const metadata = { title: 'Platform health' }

export default async function HealthPage() {
  await requireAppAccess({ module: 'projects', permission: 'projects.edit' })
  const result = await integration.getMetricsSummary()

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ProjectsPageHeader
        title="Health"
        description="Automation, webhook, and import reliability."
      />
      {result.error || !result.data ? (
        <ProjectsNotice
          title="Metrics could not be loaded"
          description={result.error?.message ?? 'Metrics could not be loaded.'}
        />
      ) : (
        <div className="max-w-4xl">
          <ProjectsMetricsSummaryPanel
            summary={toUiMetricsSummary(result.data)}
          />
        </div>
      )}
    </div>
  )
}
