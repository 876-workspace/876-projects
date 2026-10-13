import { z } from 'zod'
import { disconnectDb } from '../src/db/index.js'
import { getVocabularyMetricsForTenant } from '../src/modules/reports/index.js'

// Administrative maintenance only: never mounted as a tenant API endpoint.
const argumentsSchema = z.object({
  tenantId: z.string().trim().min(1),
  projectId: z.string().trim().min(1).optional(),
  since: z.coerce.number().int().nonnegative(),
  until: z.coerce.number().int().positive(),
})

try {
  const options: Record<string, string> = {}
  for (const argument of process.argv.slice(2)) {
    const match = /^--(tenant-id|project-id|since|until)=(.+)$/.exec(argument)
    if (!match) throw new Error(`Unsupported argument: ${argument}`)
    const key =
      match[1] === 'tenant-id'
        ? 'tenantId'
        : match[1] === 'project-id'
          ? 'projectId'
          : match[1]
    options[key] = match[2]!
  }
  const { tenantId, projectId, since, until } = argumentsSchema.parse(options)
  if (until <= since) throw new Error('until must be after since')
  const result = await getVocabularyMetricsForTenant(tenantId, {
    ...(projectId ? { projectId } : {}),
    since,
    until,
  })
  if (result.error) throw result.error
  console.log(JSON.stringify(result.data))
} catch (error) {
  console.error('Vocabulary metrics failed:', error)
  process.exitCode = 1
} finally {
  await disconnectDb()
}
