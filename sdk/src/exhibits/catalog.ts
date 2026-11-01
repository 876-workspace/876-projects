import * as schema from '../richdoc/schema.js'
import type { RichDoc, RichDocExhibitBlock } from '../richdoc/schema.js'
import type { BlockDefinition, ExhibitDefinition } from './contracts.js'
import { barChart, pieChart } from './definitions/charts.js'
import { flowDiagram } from './definitions/diagrams.js'
import { fileTree } from './definitions/code.js'

const blockSchemas = {
  timeline: schema.richDocTimelineDataSchema,
  architecture: schema.richDocArchitectureDataSchema,
  'implementation-sequence': schema.richDocImplementationSequenceDataSchema,
  comparison: schema.richDocComparisonDataSchema,
  decision: schema.richDocDecisionDataSchema,
  risk: schema.richDocRiskDataSchema,
  assumption: schema.richDocAssumptionDataSchema,
  'acceptance-criteria': schema.richDocAcceptanceCriteriaDataSchema,
  verification: schema.richDocVerificationDataSchema,
  'change-summary': schema.richDocChangeSummaryDataSchema,
  'before-after': schema.richDocBeforeAfterDataSchema,
  'api-sample': schema.richDocApiSampleDataSchema,
  table: schema.richDocTableDataSchema,
  code: schema.richDocCodeDataSchema,
}
const blocks: BlockDefinition[] = Object.entries(blockSchemas).map(
  ([id, dataSchema]) => ({
    id,
    version: 1,
    carrier: 'block',
    category: 'block',
    summary: `Structured ${id} content.`,
    whenToUse: `Use for ${id} content.`,
    whenNotToUse: 'Use prose for unstructured content.',
    schema: dataSchema,
    examples: [],
  })
)
export const exhibitCatalog: Readonly<
  Record<string, ExhibitDefinition | BlockDefinition>
> = Object.fromEntries(
  [...blocks, barChart, pieChart, flowDiagram, fileTree].map((entry) => [
    entry.id,
    entry,
  ])
)

export function resolveExhibit(
  block: RichDocExhibitBlock,
  catalog: Readonly<
    Record<string, ExhibitDefinition | BlockDefinition>
  > = exhibitCatalog
): { definition: ExhibitDefinition; data: unknown } | null {
  const definition = catalog[block.data.exhibit]
  if (
    !definition ||
    definition.carrier !== 'exhibit' ||
    block.data.version > definition.version
  )
    return null
  try {
    let data: unknown = block.data.data
    for (
      let version = block.data.version;
      version < definition.version;
      version++
    )
      data = definition.upcast(data, version)
    const parsed = definition.schema.safeParse(data)
    return parsed.success ? { definition, data: parsed.data } : null
  } catch {
    return null
  }
}

export interface ExhibitIssue {
  code: string
  message: string
  path: (string | number)[]
  blockId: string
}
export function validateExhibits(
  doc: RichDoc,
  catalog: Readonly<
    Record<string, ExhibitDefinition | BlockDefinition>
  > = exhibitCatalog
): ExhibitIssue[] {
  return doc.blocks.flatMap((block, index) => {
    if (block.type !== 'exhibit') return []
    const definition = catalog[block.data.exhibit]
    const base = ['blocks', index, 'data'] as (string | number)[]
    if (!definition || definition.carrier !== 'exhibit')
      return [
        {
          code: 'exhibit/unknown',
          message: `Unknown exhibit ${block.data.exhibit}.`,
          path: [...base, 'exhibit'],
          blockId: block.id,
        },
      ]
    if (block.data.version < 1 || block.data.version > definition.version)
      return [
        {
          code: 'exhibit/unsupported-version',
          message: `Unsupported version ${block.data.version}.`,
          path: [...base, 'version'],
          blockId: block.id,
        },
      ]
    let data: unknown = block.data.data
    try {
      for (
        let version = block.data.version;
        version < definition.version;
        version++
      )
        data = definition.upcast(data, version)
    } catch {
      return [
        {
          code: 'exhibit/invalid',
          message: 'Exhibit data could not be upcast.',
          path: [...base, 'data'],
          blockId: block.id,
        },
      ]
    }
    const result = definition.schema.safeParse(data)
    return result.success
      ? []
      : result.error.issues.map((issue) => ({
          code: 'exhibit/invalid',
          message: issue.message,
          path: [
            ...base,
            'data',
            ...issue.path.map((part) =>
              typeof part === 'symbol' ? String(part) : part
            ),
          ],
          blockId: block.id,
        }))
  })
}

function canonical(
  value: schema.RichDocExhibitBlock['data']['data']
): schema.RichDocExhibitBlock['data']['data'] {
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, canonical(value[key])])
    )
  return value
}
export function normalizeExhibits(doc: RichDoc): RichDoc {
  return {
    ...doc,
    blocks: doc.blocks.map((block) => {
      if (block.type !== 'exhibit') return block
      const resolved = resolveExhibit(block)
      if (!resolved) return block
      return {
        ...block,
        data: {
          ...block.data,
          data: canonical(block.data.data),
          projection: {
            title: resolved.definition.summary,
            text: resolved.definition.toText(resolved.data),
          },
        },
      }
    }),
  }
}
