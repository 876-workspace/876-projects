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
  return `/api/reports/ai-delivery/${report}?${search}`
}
