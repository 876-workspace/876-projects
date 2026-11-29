import { z } from 'zod'

import { reportDefinitionSchema, type ReportDefinition } from './definition.js'

export const reportCatalogEntrySchema = reportDefinitionSchema.extend({
  app: z.string().min(1),
})

export type ReportCatalogEntry = z.infer<typeof reportCatalogEntrySchema>

export function createReportRegistry<
  const T extends readonly ReportDefinition[],
>(app: string, definitions: T) {
  if (app.trim() === '') throw new Error('Report registry app is required.')
  const byKey = new Map<string, T[number]>()
  for (const definition of definitions) {
    if (byKey.has(definition.key))
      throw new Error(`Duplicate report definition key "${definition.key}".`)
    byKey.set(definition.key, definition)
  }

  return {
    app,
    get(key: string): T[number] | undefined {
      return byKey.get(key)
    },
    list(): ReportCatalogEntry[] {
      return definitions.map((definition) => ({ app, ...definition }))
    },
  }
}
