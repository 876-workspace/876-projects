import { projectsFetch } from '@876/projects/request-timeout'
import {
  AI_CATALOG_SEARCH_CAPABILITIES,
  createProjectsServiceCredential,
  type AiCatalogDeveloperSummary,
  type AiCatalogFamilySummary,
  type AiCatalogSearchCapability,
  type AiCatalogSearchList,
  type AiCatalogSearchResult,
} from '@876/projects'
import { clientIdentityHeaders } from '@876/projects/client-compat'

import {
  DEFAULT_PROJECTS_API_URL,
  readCredentials,
} from '../integration/credentials.js'
import { cliClientIdentity } from '../version.js'
import {
  enumValue,
  emit,
  flagOption,
  listOption,
  parseOptions,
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
  '       eight76 catalog search [query...] [--developer <key>] [--family <key>] [--capability <c>...] [--harness <h>] [--limit <n>] [--json]   Search catalogue models',
  '       eight76 catalog families [--developer <key>] [--json]   List model families as a tree',
  '       eight76 catalog family <key> [--json]           Show one model family and its models',
  '       eight76 catalog developers [--json]             List model developers ordered by usage',
  '       eight76 catalog sync [--json]                   Trigger an AI catalogue sync (requires PROJECTS_INTERNAL_KEY)',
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

const SEARCH_OPTIONS = {
  developer: { type: 'string' },
  family: { type: 'string' },
  capability: { type: 'string', multiple: true },
  harness: { type: 'string' },
  limit: { type: 'string' },
} satisfies OptionSpec

const FAMILIES_OPTIONS = {
  developer: { type: 'string' },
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

function limitOf(parsed: ParsedOptions, max = 200): { limit?: number } {
  const raw = stringOption(parsed, 'limit')
  if (raw === undefined) return {}
  const limit = Number(raw)
  if (!Number.isInteger(limit) || limit < 1 || limit > max)
    throw new OperatorUsageError(`--limit must be an integer from 1 to ${max}`)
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

function formatTable(headers: string[], rows: string[][]): string[] {
  const widths = headers.map((header, index) =>
    Math.max(header.length, ...rows.map((row) => (row[index] ?? '').length))
  )
  const formatRow = (cells: string[]) =>
    cells
      .map((cell, index) =>
        index === cells.length - 1 ? cell : cell.padEnd(widths[index] ?? 0)
      )
      .join('  ')
  return [formatRow(headers), ...rows.map(formatRow)]
}

export function formatSearchResultsTable(
  results: AiCatalogSearchResult[],
  effort: string | null = null
): string[] {
  const lines: string[] = []
  if (effort) lines.push(`Effort: ${effort}`)
  if (results.length === 0) {
    lines.push('No models matched.')
    return lines
  }
  const rows = results.map((item) => [
    item.deprecated ? `${item.model.key} (deprecated)` : item.model.key,
    item.model.developerName ?? item.model.developerOrgKey ?? '—',
    item.model.familyName ?? item.model.familyKey ?? '—',
    item.efforts.length > 0 ? item.efforts.join(', ') : '—',
    String(item.usage30d),
    item.installed ? 'yes' : 'no',
  ])
  lines.push(
    ...formatTable(
      ['Model', 'Developer', 'Family', 'Efforts', 'Used 30d', 'Installed'],
      rows
    )
  )
  return lines
}

export function formatSearchList(list: AiCatalogSearchList): string[] {
  const lines = formatSearchResultsTable(list.data, list.effort)
  if (list.has_more) lines.push('(more results available)')
  return lines
}

export function formatFamiliesTree(
  families: AiCatalogFamilySummary[]
): string[] {
  if (families.length === 0) return ['No model families found.']
  const byKey = new Map(families.map((family) => [family.key, family]))
  const childrenByParent = new Map<string, AiCatalogFamilySummary[]>()
  const roots: AiCatalogFamilySummary[] = []

  for (const family of families) {
    if (family.parentKey && byKey.has(family.parentKey)) {
      const bucket = childrenByParent.get(family.parentKey) ?? []
      bucket.push(family)
      childrenByParent.set(family.parentKey, bucket)
    } else {
      roots.push(family)
    }
  }

  const lines: string[] = []
  const visited = new Set<string>()
  const visit = (family: AiCatalogFamilySummary, depth: number) => {
    if (visited.has(family.key)) return
    visited.add(family.key)
    const indent = '  '.repeat(depth)
    const modelLabel =
      family.modelCount === 1 ? '1 model' : `${family.modelCount} models`
    lines.push(`${indent}${family.key} — ${family.name} (${modelLabel})`)
    for (const child of childrenByParent.get(family.key) ?? []) {
      visit(child, depth + 1)
    }
  }

  for (const root of roots) visit(root, 0)
  for (const family of families) {
    if (!visited.has(family.key)) visit(family, 0)
  }
  return lines
}

function formatDevelopersTable(
  developers: AiCatalogDeveloperSummary[]
): string[] {
  if (developers.length === 0) return ['No developers found.']
  return formatTable(
    ['Developer', 'Name', 'Models', 'Families'],
    developers.map((dev) => [
      dev.key,
      dev.name,
      String(dev.modelCount),
      String(dev.familyCount),
    ])
  )
}

async function runCatalogSync(
  args: string[],
  context: OperatorContext
): Promise<number> {
  const { out } = context
  let parsed: ParsedOptions
  try {
    parsed = parseOptions(args, {})
  } catch (error) {
    if (error instanceof OperatorUsageError) {
      out.log(error.message)
      return 2
    }
    throw error
  }

  const procEnv = context.env ?? process.env
  const creds = await readCredentials(context.homeDir).catch(() => null)
  const internalKey =
    procEnv.PROJECTS_INTERNAL_KEY?.trim() || creds?.apiKey?.trim() || ''

  if (!internalKey) {
    out.log('catalog sync needs the internal key (PROJECTS_INTERNAL_KEY)')
    return 1
  }

  const baseUrl = (
    context.api?.baseUrl ??
    creds?.projectsApiUrl ??
    procEnv.PROJECTS_API_URL?.trim() ??
    DEFAULT_PROJECTS_API_URL
  ).replace(/\/+$/, '')

  const fetchImpl = context.fetch ?? globalThis.fetch.bind(globalThis)
  const credential = createProjectsServiceCredential({
    secretKey: internalKey,
    baseUrl,
    fetch: fetchImpl,
  })
  const auth = await credential.headersFor('projects')
  if (auth.error || !auth.data) {
    out.log(auth.error?.message ?? 'Failed to authenticate internal request')
    return 1
  }

  let response: Response
  try {
    response = await projectsFetch(fetchImpl)(`${baseUrl}/internal/ai-catalog/sync`, {
      method: 'GET',
      headers: {
        ...auth.data,
        ...clientIdentityHeaders(cliClientIdentity()),
      },
      signal: AbortSignal.timeout(120_000),
    })
  } catch (error) {
    out.log(error instanceof Error ? error.message : 'Network error')
    return 1
  }

  const payload = (await response.json().catch(() => null)) as Record<
    string,
    unknown
  > | null

  if (!response.ok) {
    const errObj = payload?.error as { message?: string } | string | undefined
    const message =
      typeof errObj === 'string'
        ? errObj
        : errObj?.message || `HTTP ${response.status}`
    out.log(message)
    return 1
  }

  if (flagOption(parsed, 'json')) {
    out.log(JSON.stringify(payload, null, 2))
    return 0
  }

  if (payload && typeof payload.skipped === 'string') {
    out.log(`Catalog sync skipped: ${payload.skipped}`)
    return 0
  }

  const runs = Array.isArray(payload?.runs)
    ? (payload.runs as Array<{ source?: string; status?: string }>)
    : []
  const reconciliation = payload?.reconciliation as
    | { examined?: number; resolved?: number; executionsUpdated?: number }
    | undefined
  out.log(
    `Catalog sync complete: ${runs
      .map((run) => `${run.source ?? 'source'}=${run.status ?? 'ok'}`)
      .join(', ')}`
  )
  if (reconciliation) {
    out.log(
      `Reconciliation: examined ${reconciliation.examined ?? 0}, resolved ${reconciliation.resolved ?? 0}, executions updated ${reconciliation.executionsUpdated ?? 0}`
    )
  }
  return 0
}

export async function commandCatalog(
  args: string[],
  context: OperatorContext
): Promise<number> {
  const [sub, ...rest] = args
  const { out } = context
  switch (sub) {
    case 'search':
      return runOperator(context, rest, SEARCH_OPTIONS, async (api, parsed) => {
        const capabilities: AiCatalogSearchCapability[] = listOption(
          parsed,
          'capability'
        ).map((value) =>
          enumValue('capability', value, AI_CATALOG_SEARCH_CAPABILITIES)
        )
        const q = parsed.positionals.join(' ').trim()
        const result = unwrap(
          out,
          await api.projects.delivery.catalog.search(api.organizationId, {
            ...(q ? { q } : {}),
            ...query(parsed, {
              developer: 'developer',
              family: 'family',
              harness: 'harness',
            }),
            ...(capabilities.length > 0 ? { capabilities } : {}),
            ...limitOf(parsed, 50),
          })
        )
        if (!result) return 1
        emit(out, parsed, result, formatSearchList(result))
        return 0
      })
    case 'families':
      return runOperator(
        context,
        rest,
        FAMILIES_OPTIONS,
        async (api, parsed) => {
          const page = unwrap(
            out,
            await api.projects.delivery.catalog.families(
              api.organizationId,
              query(parsed, { developer: 'developer' })
            )
          )
          if (!page) return 1
          emit(out, parsed, page, formatFamiliesTree(page.data))
          return 0
        }
      )
    case 'family':
      return runOperator(context, rest, {}, async (api, parsed) => {
        const detail = unwrap(
          out,
          await api.projects.delivery.catalog.family(
            api.organizationId,
            requirePositional(parsed, 0, 'key')
          )
        )
        if (!detail) return 1
        const lines: string[] = [
          `${detail.family.key} — ${detail.family.name} (${detail.family.modelCount} models)`,
        ]
        if (detail.path.length > 0) {
          lines.push(
            `Path: ${detail.path.map((node) => node.name).join(' / ')} / ${detail.family.name}`
          )
        }
        if (detail.children.length > 0) {
          lines.push(
            `Children: ${detail.children.map((child) => child.key).join(', ')}`
          )
        }
        if (detail.models.length > 0) {
          lines.push(...formatSearchResultsTable(detail.models))
        }
        emit(out, parsed, detail, lines)
        return 0
      })
    case 'developers':
      return runOperator(context, rest, {}, async (api, parsed) => {
        const page = unwrap(
          out,
          await api.projects.delivery.catalog.developers(api.organizationId)
        )
        if (!page) return 1
        emit(out, parsed, page, formatDevelopersTable(page.data))
        return 0
      })
    case 'sync':
      return runCatalogSync(rest, context)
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
