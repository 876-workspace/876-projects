import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { projects } from '@/lib/clients/projects'
import { QualitySummary } from './quality-summary'

export async function QualitySummaryData({ orgId }: { orgId: string }) {
  const result = await projects.reviews.quality(orgId)
  if (result.error)
    return (
      <ProjectsNotice
        title="Review quality could not be loaded"
        description={result.error.message}
      />
    )
  return <QualitySummary quality={result.data} />
}
