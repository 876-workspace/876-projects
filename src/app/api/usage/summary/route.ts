import 'server-only'
import { summarizeUsage } from '@876/projects/contracts'
import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { searchParamsOf } from '@/app/api/_lib/reporting-api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { AGENTS_FLAG } from '@/lib/features'

const querySchema = z.strictObject({
  tz: z
    .string()
    .refine((zone) => Intl.supportedValuesOf('timeZone').includes(zone))
    .optional(),
})

/** One compact usage summary for the header ring and sheet. */
export async function GET(request: Request) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'delivery.view',
    feature: AGENTS_FLAG,
  })
  if (auth.response) return auth.response
  const parsed = querySchema.safeParse(searchParamsOf(request))
  if (!parsed.success)
    return apiJson({ error: 'Enter a valid time zone.' }, { status: 422 })
  const result = await projects.delivery.fleet.retrieve(auth.orgId, {
    signal: request.signal,
  })
  if (result.error)
    return apiJson(result, {
      status: projectsErrorStatus(result.error.code),
      headers: { 'Cache-Control': 'no-store' },
    })
  const dashboards = await requireApiAccess({ module: 'usage-dashboards' })
  const now = Math.floor(Date.now() / 1000)
  return apiJson(
    {
      data: {
        ...summarizeUsage(result.data.accounts, now, parsed.data.tz),
        allUsage: !dashboards.response,
      },
      error: null,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}
