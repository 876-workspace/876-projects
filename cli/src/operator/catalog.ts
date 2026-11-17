import {
  enumValue,
  emit,
  requireOption,
  requirePositional,
  runOperator,
  stringOption,
  unwrap,
  OperatorUsageError,
  type OperatorContext,
  type OptionSpec,
  type ParsedOptions,
} from './shared.js'

export const CATALOG_USAGE = [
  '       eight76 catalog models [--provider <key>] [--family <f>] [--lifecycle <state>] [--reasoning true|false] [--q <text>] [--starting-after <id>] [--limit <n>] [--json]   List catalogue models',
  '       eight76 catalog model <key> [--json]            Show one catalogue model',
  '       eight76 catalog harnesses [--organization <key>] [--kind <kind>] [--capability <c>] [--q <text>] [--starting-after <id>] [--limit <n>] [--json]   List catalogue harnesses',
  '       eight76 catalog harness <key> [--json]          Show one catalogue harness',
  '       eight76 catalog runtime-options --harness <h> --model <m> [--route <r>] [--json]   Show the runtime controls a harness exposes for a model',
  '       eight76 catalog attribution [--harness-key <h>] [--model-key <m>] [--route-key <r>] [--json]   Resolve keys to catalogue records and provider',
]

const LIST_OPTIONS = {
  'starting-after': { type: 'string' },
  q: { type: 'string' },
  limit: { type: 'string' },
} satisfies OptionSpec

const MODELS_OPTIONS = {
  ...LIST_OPTIONS,
  provider: { type: 'string' },
  family: { type: 'string' },
  lifecycle: { type: 'string' },
  reasoning: { type: 'string' },
} satisfies OptionSpec

const HARNESSES_OPTIONS = {
  ...LIST_OPTIONS,
  organization: { type: 'string' },
  kind: { type: 'string' },
  capability: { type: 'string' },
} satisfies OptionSpec

/** Present string options, renamed to the SDK query fields. */
function query(
  parsed: ParsedOptions,
  names: Record<string, string>
): Record<string, string> {
  const result: Record<string, string> = {}
  for (const [flag, field] of Object.entries(names)) {
    const value = stringOption(parsed, flag)
    if (value !== undefined) result[field] = value
  }
  return result
}

function limitOf(parsed: ParsedOptions): { limit?: number } {
  const raw = stringOption(parsed, 'limit')
  if (raw === undefined) return {}
  const limit = Number(raw)
  if (!Number.isInteger(limit) || limit < 1 || limit > 200)
    throw new OperatorUsageError('--limit must be an integer from 1 to 200')
  return { limit }
}

type Page = {
  data: Array<{ key: string; name: string }>
  total_count?: number | null
  has_more?: boolean
}

function pageLines(title: string, page: Page): string[] {
  const total = page.total_count != null ? ` (${page.total_count} total)` : ''
  return [
    `${title}: ${page.data.length} entr${page.data.length === 1 ? 'y' : 'ies'}${total}${page.has_more ? ' (more available)' : ''}`,
    ...page.data.map((entry) => `- ${entry.key} — ${entry.name}`),
  ]
}

export async function commandCatalog(
  args: string[],
  context: OperatorContext
): Promise<number> {
  const [sub, ...rest] = args
  const { out } = context
  switch (sub) {
    case 'models':
      return runOperator(context, rest, MODELS_OPTIONS, async (api, parsed) => {
        const reasoning = stringOption(parsed, 'reasoning')
        const page = unwrap(
          out,
          await api.projects.delivery.catalog.models(api.organizationId, {
            ...query(parsed, {
              'starting-after': 'startingAfter',
              provider: 'provider',
              family: 'family',
              lifecycle: 'lifecycle',
              q: 'q',
            }),
            ...(reasoning !== undefined
              ? {
                  supportsReasoning:
                    enumValue('reasoning', reasoning, ['true', 'false']) ===
                    'true',
                }
              : {}),
            ...limitOf(parsed),
          })
        )
        if (!page) return 1
        emit(out, parsed, page, pageLines('Models', page))
        return 0
      })
    case 'model':
      return runOperator(context, rest, {}, async (api, parsed) => {
        const entry = unwrap(
          out,
          await api.projects.delivery.catalog.model(
            api.organizationId,
            requirePositional(parsed, 0, 'key')
          )
        )
        if (!entry) return 1
        out.log(JSON.stringify(entry, null, 2))
        return 0
      })
    case 'harnesses':
      return runOperator(
        context,
        rest,
        HARNESSES_OPTIONS,
        async (api, parsed) => {
          const page = unwrap(
            out,
            await api.projects.delivery.catalog.harnesses(api.organizationId, {
              ...query(parsed, {
                'starting-after': 'startingAfter',
                organization: 'organization',
                kind: 'kind',
                capability: 'capability',
                q: 'q',
              }),
              ...limitOf(parsed),
            })
          )
          if (!page) return 1
          emit(out, parsed, page, pageLines('Harnesses', page))
          return 0
        }
      )
    case 'harness':
      return runOperator(context, rest, {}, async (api, parsed) => {
        const entry = unwrap(
          out,
          await api.projects.delivery.catalog.harness(
            api.organizationId,
            requirePositional(parsed, 0, 'key')
          )
        )
        if (!entry) return 1
        out.log(JSON.stringify(entry, null, 2))
        return 0
      })
    case 'runtime-options':
      return runOperator(
        context,
        rest,
        {
          harness: { type: 'string' },
          model: { type: 'string' },
          route: { type: 'string' },
        },
        async (api, parsed) => {
          const route = stringOption(parsed, 'route')
          const options = unwrap(
            out,
            await api.projects.delivery.catalog.runtimeOptions(
              api.organizationId,
              {
                harness: requireOption(parsed, 'harness'),
                model: requireOption(parsed, 'model'),
                ...(route !== undefined ? { route } : {}),
              }
            )
          )
          if (!options) return 1
          out.log(JSON.stringify(options, null, 2))
          return 0
        }
      )
    case 'attribution':
      return runOperator(
        context,
        rest,
        {
          'harness-key': { type: 'string' },
          'model-key': { type: 'string' },
          'route-key': { type: 'string' },
        },
        async (api, parsed) => {
          const resolved = unwrap(
            out,
            await api.projects.delivery.catalog.resolve(api.organizationId, {
              harnessKey: stringOption(parsed, 'harness-key') ?? null,
              modelKey: stringOption(parsed, 'model-key') ?? null,
              routeKey: stringOption(parsed, 'route-key') ?? null,
            })
          )
          if (!resolved) return 1
          out.log(JSON.stringify(resolved, null, 2))
          return 0
        }
      )
    default:
      out.log(CATALOG_USAGE.join('\n'))
      return 2
  }
}
