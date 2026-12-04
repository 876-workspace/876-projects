import type { MetricDefinition, StatisticScope } from './definition.js'

export type StatisticCategory = { key: string; label: string }

export type MetricRegistryLike = {
  owner: string
  get(key: string): MetricDefinition | undefined
  list(): MetricDefinition[]
  categories(): StatisticCategory[]
}

export function createMetricRegistry<
  const T extends readonly MetricDefinition[],
>(
  owner: string,
  definitions: T,
  options: { categories: readonly StatisticCategory[] }
) {
  if (owner.trim() === '') throw new Error('Metric registry owner is required.')
  const categoryKeys = new Set<string>()
  for (const category of options.categories) {
    if (categoryKeys.has(category.key))
      throw new Error(`Duplicate statistic category key "${category.key}".`)
    categoryKeys.add(category.key)
  }
  const byKey = new Map<string, T[number]>()
  for (const definition of definitions) {
    if (!categoryKeys.has(definition.category))
      throw new Error(
        `Metric "${definition.key}" has unknown category "${definition.category}".`
      )
    if (definition.owner !== owner)
      throw new Error(
        `Metric "${definition.key}" is owned by "${definition.owner}", not "${owner}".`
      )
    if (byKey.has(definition.key))
      throw new Error(`Duplicate metric definition key "${definition.key}".`)
    byKey.set(definition.key, definition)
  }

  return {
    owner,
    categories(): StatisticCategory[] {
      return [...options.categories]
    },
    forScope(scope: StatisticScope): T[number][] {
      return definitions.filter((definition) =>
        definition.scopes.includes(scope)
      )
    },
    list(): T[number][] {
      return [...definitions]
    },
    get(key: string): T[number] | undefined {
      return byKey.get(key)
    },
    has(key: string): key is T[number]['key'] {
      return byKey.has(key)
    },
  }
}
