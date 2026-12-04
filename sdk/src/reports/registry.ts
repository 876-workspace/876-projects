import type { StatisticScope } from '../metrics/definition.js'
import type { ReportDefinition } from './definition.js'

export function createReportRegistry<
  const T extends readonly ReportDefinition[],
>(definitions: T) {
  const byKey = new Map<string, T[number]>()
  for (const definition of definitions) {
    if (byKey.has(definition.key))
      throw new Error(`Duplicate report definition key "${definition.key}".`)
    byKey.set(definition.key, definition)
  }

  return {
    get(key: string): T[number] | undefined {
      return byKey.get(key)
    },
    has(key: string): key is T[number]['key'] {
      return byKey.has(key)
    },
    list(): T[number][] {
      return [...definitions]
    },
    forScope(scope: StatisticScope): T[number][] {
      return definitions.filter((definition) =>
        definition.scopes.includes(scope)
      )
    },
  }
}
