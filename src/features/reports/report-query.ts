import type { AiDeliveryExport, AiDeliveryReportQuery } from '@/types/reporting'

export function aiDeliveryExportHref(
  report: AiDeliveryExport,
  period: AiDeliveryReportQuery
): string {
  const search = new URLSearchParams({
    from: String(period.from),
    to: String(period.to),
  })
  if (period.projectId) search.set('projectId', period.projectId)
  if (period.developer) search.set('developer', period.developer)
  if (period.family) search.set('family', period.family)
  if (period.model) search.set('model', period.model)
  if (period.effort) search.set('effort', period.effort)
  return `/api/reports/ai-delivery/${report}?${search}`
}
