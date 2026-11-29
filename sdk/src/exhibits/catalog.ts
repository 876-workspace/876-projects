import * as schema from '../richdoc/schema.js'
import type { RichDoc, RichDocExhibitBlock } from '../richdoc/schema.js'
import type { BlockDefinition, ExhibitDefinition } from './contracts.js'
import {
  barChart,
  pieChart,
  lineChart,
  metricRow,
} from './definitions/charts.js'
import { flowDiagram, statesDiagram } from './definitions/diagrams.js'
import { fileTree, codeDiff } from './definitions/code.js'
import {
  workIssues,
  workDependencies,
  prStatus,
  runProgress,
} from './definitions/work.js'
import { createVisualPlanFixture } from '../richdoc/visual-plan-fixture.js'
import {
  scenarios,
  steps,
  tradeoffs,
  sequence,
  dataSchema,
} from './definitions/explanation.js'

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
const blockGuidance: Record<
  keyof typeof blockSchemas,
  [string, string, string]
> = {
  timeline: [
    'Events in time.',
    'Show the order and timing of milestones.',
    'Use a sequence when dates do not matter.',
  ],
  architecture: [
    'Components and their connections.',
    'Show how system components interact.',
    'Use prose for a single relationship.',
  ],
  'implementation-sequence': [
    'Ordered implementation steps.',
    'Show the order of work and its progress.',
    'Use a timeline when dates are central.',
  ],
  comparison: [
    'Options compared side by side.',
    'Show differences between alternatives.',
    'Use prose for a single option.',
  ],
  decision: [
    'A decision and its status.',
    'Record what was decided and why.',
    'Use an assumption for an untested premise.',
  ],
  risk: [
    'A risk and its mitigation.',
    'Show what could go wrong and how to respond.',
    'Use an assumption for an uncertainty without a consequence.',
  ],
  assumption: [
    'An assumption or unknown.',
    'Identify a premise that needs confirmation.',
    'Use a decision for an agreed choice.',
  ],
  'acceptance-criteria': [
    'Conditions for acceptance.',
    'Show observable outcomes required for acceptance.',
    'Use verification for the checks performed.',
  ],
  verification: [
    'Verification checks and results.',
    'Show how the work is checked.',
    'Use acceptance criteria for the outcomes required.',
  ],
  'change-summary': [
    'A summary of changes.',
    'Show what was added, changed, fixed or removed.',
    'Use a detailed sequence for implementation order.',
  ],
  'before-after': [
    'A before and after comparison.',
    'Show the effect of a proposed change.',
    'Use a comparison for more than two alternatives.',
  ],
  'api-sample': [
    'An API request and response.',
    'Show the shape of an API exchange.',
    'Use a code block for a general code example.',
  ],
  table: [
    'Rows and columns of structured information.',
    'Compare related values across rows.',
    'Use prose for a simple statement.',
  ],
  code: [
    'A source code example.',
    'Show exact code or configuration.',
    'Use prose when syntax is not relevant.',
  ],
}
const examples = createVisualPlanFixture().blocks
const blocks: BlockDefinition[] = Object.entries(blockSchemas).map(
  ([id, dataSchema]) => ({
    id,
    version: 1,
    carrier: 'block',
    category: 'block',
    summary: blockGuidance[id as keyof typeof blockSchemas][0],
    whenToUse: blockGuidance[id as keyof typeof blockSchemas][1],
    whenNotToUse: blockGuidance[id as keyof typeof blockSchemas][2],
    schema: dataSchema,
    examples: examples
      .filter((block) => block.type === id)
      .slice(0, 1)
      .map((block) => block.data),
  })
)
export const exhibitCatalog: Readonly<
  Record<string, ExhibitDefinition | BlockDefinition>
> = Object.fromEntries(
  [
    ...blocks,
    barChart,
    pieChart,
    lineChart,
    metricRow,
    flowDiagram,
    statesDiagram,
    fileTree,
    codeDiff,
    workIssues,
    workDependencies,
    prStatus,
    runProgress,
    scenarios,
    steps,
    tradeoffs,
    sequence,
    dataSchema,
  ].map((entry) => [entry.id, entry])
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
    if (
      result.success &&
      block.data.exhibit === 'model.scenarios' &&
      !block.data.evidence &&
      scenariosHaveNumbers(result.data)
    )
      return [
        {
          code: 'exhibit/evidence-required',
          message: 'Numeric scenarios require evidence.',
          path: [...base, 'evidence'],
          blockId: block.id,
        },
      ]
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

function scenariosHaveNumbers(data: unknown): boolean {
  const parsed = scenarios.schema.safeParse(data)
  if (!parsed.success) return false
  const value = parsed.data as { outcomes: { metrics: { value: unknown }[] }[] }
  return value.outcomes.some((outcome) =>
    outcome.metrics.some((metric) => typeof metric.value === 'number')
  )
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
