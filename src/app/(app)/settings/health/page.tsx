import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { toUiMetricsSummary } from '@/lib/integration-mappers'
import { integration } from '@/lib/clients/integration'
import {
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'

import { ProjectsMetricsSummaryPanel } from './_components/metrics-summary-panel.js'
import { Callout } from '@/design-system/data/callout'

export const metadata = { title: 'Platform health' }

export default async function HealthPage() {
  await requireAppAccess({ module: 'projects', permission: 'projects.edit' })
  const result = await integration.getMetricsSummary()

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageHeader>
        <PageTitle>Health</PageTitle>
        <PageDescription>
          Automation, webhook, and import reliability.
        </PageDescription>
      </PageHeader>
      {result.error || !result.data ? (
        <Callout
          tone="negative"
          role="alert"
          label="Metrics could not be loaded"
        >
          {result.error?.message ?? 'Metrics could not be loaded.'}
        </Callout>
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
