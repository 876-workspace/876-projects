import { projects } from '@/lib/clients/projects'
import { QualitySummary } from './quality-summary'
import { SectionUnavailable } from '@/design-system/layout/recoverable-section'

export async function QualitySummaryData({ orgId }: { orgId: string }) {
  const result = await projects.reviews.quality(orgId)
  if (result.error)
    return (
      <SectionUnavailable title="Review quality could not be loaded" />
    )
  return <QualitySummary quality={result.data} />
}
