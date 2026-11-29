#!/usr/bin/env node
// Generate mcp/src/operations/catalog.ts from the MCP tool inventory CSV.
//
// Usage: node scripts/agent-tools/inventory-to-catalog.mjs [--input <csv>] [--check]
//
// Internal maintainer tool. The inventory is a planning artifact kept in the
// maintainers' private planning archive (default path below); it is not part
// of the public repository, so outside that checkout pass --input or edit
// mcp/src/operations/catalog.ts through a reviewed change instead.
//
// Reads `legacy_tool, operation, route, effect` from every inventory row and
// writes the operation-id -> catalog record map the operation registry uses
// (`legacy` keeps the old tool name for the coverage test only).
// Rows with route `cli` hold an `eight76 ...` command in the `operation`
// column; their operation id is derived from the legacy name (`<noun>.<verb>`,
// plural noun before `_list` made singular) and the command goes in `cli`.
// With --check the file is not written; the script exits 1 when it is stale.
//
// Node built-ins only.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptDir = dirname(fileURLToPath(import.meta.url))
const repoDir = join(scriptDir, '..', '..')
const inputFlag = process.argv.indexOf('--input')
const inputPath =
  inputFlag >= 0 && process.argv[inputFlag + 1]
    ? process.argv[inputFlag + 1]
    : join(repoDir, 'plans/mcp-tool-surface/inventory.csv')
if (!existsSync(inputPath)) {
  console.error(
    `inventory-to-catalog: ${inputPath} not found; pass --input <csv>.`
  )
  process.exit(1)
}
const outputPath = join(repoDir, 'mcp/src/operations/catalog.ts')

/**
 * The input field a `ref` fills, for operations whose schema the registrar's
 * default rule (a required string field named id, key, ref, the resource or
 * `<resource>Id`) cannot read: another name, or aliases that are all optional.
 * Operations with two identifying fields (github_issue.*, change_tour.get,
 * plan_exhibit.get, software_entity.update) have none.
 */
const REF_PARAM_OVERRIDES = {
  'acceptance_criteria.delete': 'criterion',
  'acceptance_criteria.get': 'criterion',
  'acceptance_criteria.update': 'criterion',
  'access_request.get': 'requestId',
  'access_request.grant': 'requestId',
  'acceptance_criteria.list': 'issue',
  'ai_catalog_harness.get': 'harness',
  'ai_catalog_model.get': 'model',
  'custom_record.get': 'record',
  'decision_impact.get': 'decision',
  'decision_reference.update': 'decision',
  'delegation.get': 'taskId',
  'development_policy.get': 'project',
  'development_policy.update': 'project',
  'execution_report.get': 'report',
  'execution_rollup.get': 'executionId',
  'execution_timeline.get': 'executionId',
  'issue.get': 'issue',
  'issue.get_brief': 'issue',
  'issue.get_delivery': 'issue',
  'issue.history': 'issue',
  'issue.update': 'issue',
  'issue_comment.list': 'issue',
  'issue_dependency.list': 'issue',
  'issue_development_link.list': 'issue',
  'issue_plan.get': 'issue',
  'issue_plan.history': 'issue',
  'issue_plan.update': 'issue',
  'plan_artifact.get': 'artifactRef',
  'plan_document.get': 'path',
  'plan_phase.update': 'phaseId',
  'record_attachment.get': 'fileId',
  'release_notes.get': 'releaseId',
  'release_notes.update': 'releaseId',
  'repositories.update': 'repository',
  'brief.list': 'run',
  'run.list': 'issue',
  'run_step.delete': 'step',
  'run_step.get': 'step',
  'run_step.list': 'run',
  'run_step.update': 'step',
  'session.update': 'session',
  'software_entity.get': 'entityRef',
  'verification.update': 'check',
}

/**
 * The inventory gives some `context` tools one shared id. Tools register under
 * their operation id and the registry keys tools by that name, so each needs
 * its own.
 */
const UNIQUE_CONTEXT_IDS = {
  execution_context: 'context.execution',
  work_context_get: 'context.work',
}

const ROUTES = ['read', 'write', 'workflow', 'context', 'session', 'cli']
const EFFECTS = ['read', 'write', 'destructive']

/** RFC 4180 style parser: quoted fields, doubled quotes, CRLF or LF. */
function parseCsv(text) {
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"'
        i += 1
      } else if (char === '"') quoted = false
      else field += char
    } else if (char === '"') quoted = true
    else if (char === ',') {
      row.push(field)
      field = ''
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i += 1
      row.push(field)
      field = ''
      if (row.some((cell) => cell !== '')) rows.push(row)
      row = []
    } else field += char
  }
  if (field !== '' || row.length) {
    row.push(field)
    rows.push(row)
  }
  return rows
}

/** `agent_routing_get` -> `agent_routing.get`; `ai_catalog_models_list` -> `ai_catalog_model.list`. */
function deriveId(legacyTool) {
  const cut = legacyTool.lastIndexOf('_')
  if (cut < 0)
    throw new Error(`Cannot derive an operation id from ${legacyTool}`)
  let noun = legacyTool.slice(0, cut)
  const verb = legacyTool.slice(cut + 1)
  if (verb === 'list') {
    if (noun.endsWith('ies')) noun = `${noun.slice(0, -3)}y`
    else if (noun.endsWith('sses')) noun = noun.slice(0, -2)
    else if (noun.endsWith('s')) noun = noun.slice(0, -1)
  }
  return `${noun}.${verb}`
}

function build() {
  const [header, ...rows] = parseCsv(readFileSync(inputPath, 'utf8'))
  const column = (name) => {
    const index = header.indexOf(name)
    if (index < 0) throw new Error(`inventory.csv has no ${name} column`)
    return index
  }
  const [tool, operation, route, effect] = [
    'legacy_tool',
    'operation',
    'route',
    'effect',
  ].map(column)

  const entries = new Map()
  const ids = new Map()
  for (const row of rows) {
    const legacy = row[tool]
    if (entries.has(legacy)) throw new Error(`Duplicate legacy tool ${legacy}`)
    if (!ROUTES.includes(row[route]))
      throw new Error(`${legacy}: unknown route ${row[route]}`)
    if (!EFFECTS.includes(row[effect]))
      throw new Error(`${legacy}: unknown effect ${row[effect]}`)
    const isCli = row[route] === 'cli'
    const id = isCli
      ? deriveId(legacy)
      : (UNIQUE_CONTEXT_IDS[legacy] ?? row[operation])
    if (!/^[a-z0-9_]+(\.[a-z0-9_]+)+$/.test(id) && !isCli)
      throw new Error(`${legacy}: invalid operation id ${id}`)
    if (ids.has(id))
      throw new Error(`${legacy}: id ${id} is also used by ${ids.get(id)}`)
    ids.set(id, legacy)
    entries.set(legacy, {
      id,
      legacy,
      route: row[route],
      effect: row[effect],
      cli: isCli ? row[operation] : undefined,
      refParam: REF_PARAM_OVERRIDES[id],
    })
  }
  for (const id of Object.keys(REF_PARAM_OVERRIDES))
    if (!ids.has(id)) throw new Error(`refParam override for unknown id ${id}`)

  const body = [...entries.values()]
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((entry) => {
      const lines = [
        `    route: '${entry.route}',`,
        `    effect: '${entry.effect}',`,
      ]
      if (entry.cli) lines.push(`    cli: '${entry.cli}',`)
      if (entry.refParam) lines.push(`    refParam: '${entry.refParam}',`)
      lines.push(`    legacy: '${entry.legacy}',`)
      return `  '${entry.id}': {\n${lines.join('\n')}\n  },`
    })
    .join('\n')

  return `// GENERATED by scripts/agent-tools/inventory-to-catalog.mjs from the
// maintainers' MCP tool inventory. Do not edit by hand; edit the inventory
// and regenerate with that script.

export type CatalogEntry = {
  /** 'issue.update', 'context.assignment', 'delegate.start' */
  id: string
  route: 'read' | 'write' | 'workflow' | 'context' | 'session' | 'cli'
  effect: 'read' | 'write' | 'destructive'
  /** For route 'cli': the eight76 command that replaces the tool. */
  cli?: string
  /** The input field a ref fills, when the schema's own fields do not say. */
  refParam?: string
}

/** What the catalog stores per operation; the id is its key. */
export type CatalogRecord = Omit<CatalogEntry, 'id'> & {
  /** The tool's name before it was registered under its operation id. */
  legacy: string
}

/** Operation id -> route, effect and CLI command, sorted by id. */
export const OPERATION_CATALOG: Readonly<Record<string, CatalogRecord>> = {
${body}
}
`
}

const generated = build()
if (process.argv.includes('--check')) {
  let current = ''
  try {
    current = readFileSync(outputPath, 'utf8')
  } catch {
    // Missing file counts as stale.
  }
  if (current !== generated) {
    console.error(`${outputPath} is stale; run inventory-to-catalog.mjs`)
    process.exit(1)
  }
} else {
  mkdirSync(dirname(outputPath), { recursive: true })
  writeFileSync(outputPath, generated)
  console.log(`wrote ${outputPath}`)
}
