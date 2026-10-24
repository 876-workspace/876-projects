import { z } from 'zod'
import { disconnectDb } from '../src/db/index.js'
import { reconcileExactObservations } from '../src/modules/ai-catalog/ai-catalog.reconciliation.js'
import { withCatalogTransaction } from '../src/modules/ai-catalog/ai-catalog.repository.js'
import { enrichModelObservations } from '../src/modules/ai-catalog/ai-catalog.enrichment.js'

// Administrative maintenance only: never mounted as a tenant API endpoint.
const argumentsSchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(200),
  startingAfter: z.string().min(1).optional(),
})

try {
  const options: Record<string, string> = {}
  const enrich = process.argv.includes('--enrich')
  for (const argument of process.argv.slice(2)) {
    if (argument === '--enrich') continue
    const match = /^--(limit|starting-after)=(.+)$/.exec(argument)
    if (!match) throw new Error(`Unsupported argument: ${argument}`)
    options[match[1] === 'starting-after' ? 'startingAfter' : 'limit'] =
      match[2]!
  }
  const { limit, startingAfter } = argumentsSchema.parse(options)
  const result = await withCatalogTransaction(() =>
    reconcileExactObservations(limit, startingAfter)
  )
  console.log(JSON.stringify(result))
  if (enrich)
    console.log(
      JSON.stringify(await enrichModelObservations(limit, startingAfter))
    )
} catch (error) {
  console.error('Catalogue reconciliation failed:', error)
  process.exitCode = 1
} finally {
  await disconnectDb()
}
