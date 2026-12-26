import { parseCatalogQuery } from '@876/projects/ai-catalog/search-query'
import type { AiModelListRow } from '@876/projects/contracts'
import { aiModelViews } from '@876/projects/views'

import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import type { ViewFieldBuilder } from '../../platform/views/compile.js'
import {
  dateColumn,
  listCondition,
  ownColumn,
} from '../../platform/views/list-condition.js'
import { filterConditions } from '../../platform/views/resolve-list-query.js'
import { resourceListHandlers } from '../list-views/resource-list.js'
import { searchCatalogModels } from './ai-catalog.search-repository.js'
import { serializeCatalogSearchResult } from './ai-catalog.serializers.js'
import { listModelPricesBatch } from './ai-catalog.service.js'

const DAY = 86_400
const since30Days = () => BigInt(nowUnixSeconds() - 30 * DAY)
/** More models than the catalogue holds, so a search names every match. */
const EVERY_MODEL = 100_000

/** An ability the catalogue records as a key of `capabilities`. */
const ability =
  (key: string): ViewFieldBuilder =>
  ({ value }) => {
    const is = (equals: unknown) => ({ capabilities: { path: [key], equals } })
    // A model the catalogue says nothing about counts as without the ability.
    return value === false
      ? { OR: [is(false), is(Prisma.JsonNull), is(Prisma.DbNull)] }
      : is(true)
  }

/** Reads the families once, to match a family and every one below it. */
async function familyCondition(): Promise<ViewFieldBuilder> {
  const families = await prisma.aiModelFamily.findMany({
    select: { key: true, parentKey: true },
  })
  const below = (roots: readonly string[]) => {
    const found = new Set(roots)
    for (let size = 0; size !== found.size;) {
      size = found.size
      for (const { key, parentKey } of families)
        if (parentKey && found.has(parentKey)) found.add(key)
    }
    return [...found]
  }
  const condition = listCondition(ownColumn, 'familyKey', true)
  return (input) =>
    condition({
      ...input,
      value: Array.isArray(input.value)
        ? below(input.value as string[])
        : input.value,
    })
}

const harnessCondition: ViewFieldBuilder = ({ operator, value }) => {
  const match = Array.isArray(value)
    ? { harnessKey: { in: value as string[] } }
    : {}
  return operator === 'has-any' || operator === 'is-not-empty'
    ? { harnessModels: { some: match } }
    : { harnessModels: { none: match } }
}

const emptyLast = (column: string) => (direction: 'asc' | 'desc') => [
  { [column]: { sort: direction, nulls: 'last' } },
]

export const aiModelList = resourceListHandlers<object, AiModelListRow>({
  resource: aiModelViews,
  model: () => prisma.aiModel,
  async where({ tenantId }, { q }) {
    if (!q) return { data: {}, error: null }
    const found = await searchCatalogModels({
      tenantId,
      since30d: since30Days(),
      ...parseCatalogQuery(q),
      limit: EVERY_MODEL,
    })
    return { data: { id: { in: found.map((row) => row.id) } }, error: null }
  },
  fieldMap: async (_request, filter) => ({
    name: { path: 'name', type: 'text' },
    lifecycle: { path: 'lifecycle' },
    developer: listCondition(ownColumn, 'developerOrgKey', true),
    ...(filterConditions(filter).some(({ field }) => field === 'family')
      ? { family: await familyCondition() }
      : {}),
    harness: harnessCondition,
    tools: ability('toolCall'),
    reasoning: ability('reasoning'),
    imageInput: ability('inputImage'),
    textOutput: ability('outputText'),
    openWeights: ({ value }) =>
      value === false
        ? { OR: [{ openWeights: false }, { openWeights: null }] }
        : { openWeights: true },
    contextWindow: { path: 'contextWindow', type: 'number', nullable: true },
    releasedAt: dateColumn('releasedAt', true),
  }),
  sortMap: {
    releasedAt: emptyLast('releasedAt'),
    name: 'name',
    contextWindow: emptyLast('contextWindow'),
  },
  groups: { lifecycle: 'lifecycle', developer: 'developerOrgKey' },
  async options() {
    const args = {
      where: {},
      orderBy: { name: 'asc' as const },
      select: { key: true, name: true },
    }
    const [developer, family, harness] = await Promise.all([
      prisma.aiOrganization.findMany({
        ...args,
        where: { developedModels: { some: {} } },
      }),
      prisma.aiModelFamily.findMany(args),
      prisma.aiHarness.findMany(args),
    ])
    const choices = (rows: Array<{ key: string; name: string }>) =>
      rows.map(({ key, name }) => ({ value: key, label: name }))
    return {
      developer: choices(developer),
      family: choices(family),
      harness: choices(harness),
    }
  },
  async items({ organizationId, tenantId }, ids) {
    const rows = await searchCatalogModels({
      tenantId,
      since30d: since30Days(),
      terms: [],
      normalized: '',
      ids,
      limit: ids.length,
    })
    const prices = await listModelPricesBatch(
      organizationId,
      rows.map((row) => row.key)
    )
    return rows.map((row) => {
      const { matchedOn: _matchedOn, ...item } =
        serializeCatalogSearchResult(row)
      const direct = (prices.data?.[row.key] ?? []).filter(
        (price) => price.routeKey === `direct:${row.providerKey}`
      )
      // The developer's standard price, or its first other one.
      const price =
        direct.find((option) => option.serviceTier === null) ?? direct[0]
      return {
        ...item,
        id: row.id,
        lifecycle: item.model.lifecycle as AiModelListRow['lifecycle'],
        price: price
          ? {
              inputPerMillion: price.inputPerMillion,
              outputPerMillion: price.outputPerMillion,
              currency: price.currency,
            }
          : null,
      }
    })
  },
})
