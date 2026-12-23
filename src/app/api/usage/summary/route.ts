import 'server-only'
import { summarizeUsage } from '@876/projects/contracts'
import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { searchParamsOf } from '@/app/api/_lib/reporting-api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { AGENTS_FLAG } from '@/lib/features'

/** Whether the runtime can format the zone. `Intl.supportedValuesOf` leaves out valid zones that browsers report, such as UTC and Asia/Kolkata. */
function isTimeZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone })
    return true
  } catch {
    return false
  }
}

const querySchema = z.strictObject({
  tz: z.string().max(64).refine(isTimeZone).optional(),
})

/** One compact usage summary for the header ring and sheet. */
export async function GET(request: Request) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'delivery.view',
    feature: AGENTS_FLAG,
    report: ['usage-dashboards'],
  })
  if (auth.response) return auth.response
  const parsed = querySchema.safeParse(searchParamsOf(request))
  if (!parsed.success)
    return apiJson({ error: 'Enter a valid time zone.' }, { status: 422 })
  const result = await projects.delivery.fleet.accounts(auth.orgId, {
    signal: request.signal,
  })
  if (result.error)
    return apiJson(result, {
      status: projectsErrorStatus(result.error.code),
      headers: { 'Cache-Control': 'no-store' },
    })
  const now = Math.floor(Date.now() / 1000)
  return apiJson(
    {
      data: {
        ...summarizeUsage(result.data.accounts, now, parsed.data.tz),
        allUsage: auth.modules['usage-dashboards'],
      },
      error: null,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}
