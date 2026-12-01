import { projects } from '@/lib/clients/projects'
import { QualitySummary } from './quality-summary'
import { Callout } from '@/design-system/data/callout'

export async function QualitySummaryData({ orgId }: { orgId: string }) {
  const result = await projects.reviews.quality(orgId)
  if (result.error)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="Review quality could not be loaded"
      >
        {result.error.message}
      </Callout>
    )
  return <QualitySummary quality={result.data} />
}
