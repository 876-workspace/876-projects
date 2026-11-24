#!/usr/bin/env node
/**
 * Checks the Prisma schema against `.agents/rules/database-schema.md`.
 *
 * Reads `apps/api/prisma/schema/*.prisma`, the extension schema directory named
 * by `PROJECTS_SCHEMA_EXTENSIONS_DIR` (or `--extensions-dir`), and the SQL under
 * `apps/api/prisma/migrations`. It never connects to a database.
 *
 * Rules (the key of a violation is `<rule>:<Model>` or `<rule>:<Model>.<field>`):
 *   tenant-column     tenant-owned model without a tenant column
 *   tenant-unique     tenant-owned model that another model references, without
 *                     `@@unique([tenantId, id])`
 *   cross-tenant-fk   single-column relation between two tenant-owned models
 *   fk-index          relation whose foreign-key columns do not lead an index
 *   timestamptz       `DateTime` field without `@db.Timestamptz`
 *   float             `Float` field
 *   integer-at        `Int` field named `...At` (Unix seconds are `BigInt`)
 *   state-check       kind/status/state/role/visibility column with no CHECK
 *                     in the migrations
 *
 * A model is tenant-owned when it has a tenant column or a relation to a
 * tenant-owned model. `Tenant` itself is the root and is not tenant-owned.
 *
 * Violations that existed when the check was introduced live in
 * `scripts/database-schema-baseline.json`. A violation outside the baseline
 * fails, and so does a baseline entry that no longer applies, so the baseline
 * only shrinks. Regenerate it with `--update-baseline` after fixing violations.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repositoryRoot = fileURLToPath(new URL('../', import.meta.url))

export const RULES = [
  'tenant-column',
  'tenant-unique',
  'cross-tenant-fk',
  'fk-index',
  'timestamptz',
  'float',
  'integer-at',
  'state-check',
]

const TENANT_COLUMNS = ['tenantId', 'organizationId']
const TENANT_ROOT_MODELS = new Set(['Tenant'])
/** Small global reference tables a foreign key may point at without an index. */
const GLOBAL_REFERENCE_MODELS = new Set()
const STATE_NAME =
  /^(kind|status|state|role|visibility)$|[a-z0-9](Kind|Status|State|Role|Visibility)$/

const SCALARS = new Set([
  'String',
  'Int',
  'BigInt',
  'Float',
  'Decimal',
  'Boolean',
  'DateTime',
  'Json',
  'Bytes',
])

/** Removes a trailing `//` comment that is outside a string literal. */
function stripComment(line) {
  let quoted = false
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index]
    if (char === '\\' && quoted) index += 1
    else if (char === '"') quoted = !quoted
    else if (!quoted && char === '/' && line[index + 1] === '/')
      return line.slice(0, index)
  }
  return line
}

function depthChange(text) {
  let depth = 0
  let quoted = false
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (char === '\\' && quoted) index += 1
    else if (char === '"') quoted = !quoted
    else if (!quoted && (char === '(' || char === '[')) depth += 1
    else if (!quoted && (char === ')' || char === ']')) depth -= 1
  }
  return depth
}

/** The text between the parenthesis after `marker` and its matching close. */
function balanced(text, marker) {
  const start = text.indexOf(marker)
  if (start === -1) return null
  const open = start + marker.length
  let depth = 1
  for (let index = open; index < text.length; index += 1) {
    if (text[index] === '(') depth += 1
    else if (text[index] === ')') {
      depth -= 1
      if (depth === 0) return text.slice(open, index)
    }
  }
  return null
}

function columnList(text) {
  return text
    .split(',')
    .map((part) => part.replace(/\(.*\)/, '').trim())
    .filter(Boolean)
}

function listAfter(text, key) {
  const match = text.match(new RegExp(`${key}\\s*:\\s*\\[([^\\]]*)\\]`))
  return match ? columnList(match[1]) : null
}

/** Parses the models of one Prisma schema file. */
export function parseModels(source, origin = 'schema') {
  const models = []
  let current = null
  let pending = ''
  let depth = 0
  for (const rawLine of source.split('\n')) {
    const line = stripComment(rawLine)
    if (!current) {
      const start = line.match(/^\s*model\s+(\w+)\s*\{/)
      if (start)
        current = {
          name: start[1],
          origin,
          table: start[1],
          fields: [],
          indexes: [],
          uniques: [],
        }
      continue
    }
    if (pending === '' && /^\s*\}/.test(line)) {
      models.push(current)
      current = null
      continue
    }
    if (line.trim() === '' && pending === '') continue
    pending = pending === '' ? line.trim() : `${pending} ${line.trim()}`
    depth += depthChange(line)
    if (depth > 0) continue
    const statement = pending
    pending = ''
    depth = 0
    if (statement.startsWith('@@')) readBlockAttribute(current, statement)
    else readField(current, statement)
  }
  return models
}

function readBlockAttribute(model, statement) {
  const name = statement.match(/^@@(\w+)/)?.[1]
  if (name === 'map') {
    const table = statement.match(/^@@map\(\s*"([^"]+)"/)
    if (table) model.table = table[1]
    return
  }
  const columns = columnList(
    statement.match(/\(\s*(?:fields\s*:\s*)?\[([^\]]*)\]/)?.[1] ?? ''
  )
  if (columns.length === 0) return
  if (name === 'index') model.indexes.push(columns)
  else if (name === 'unique' || name === 'id') {
    model.uniques.push(columns)
    model.indexes.push(columns)
  }
}

function readField(model, statement) {
  const match = statement.match(
    /^(\w+)\s+(Unsupported\("[^"]*"\)|\w+)(\[\])?(\?)?(?:\s+(.*))?$/
  )
  if (!match) return
  const [, name, type, list, , attributes = ''] = match
  const field = {
    name,
    type,
    list: Boolean(list),
    column: attributes.match(/@map\(\s*"([^"]+)"/)?.[1] ?? name,
    timestamptz: /@db\.Timestamptz/.test(attributes),
    relation: null,
  }
  const relation = balanced(attributes, '@relation(')
  if (relation !== null) {
    field.relation = {
      fields: listAfter(relation, 'fields'),
      references: listAfter(relation, 'references'),
    }
  }
  if (/(?<!@)@id\b/.test(attributes) || /(?<!@)@unique\b/.test(attributes)) {
    model.uniques.push([name])
    model.indexes.push([name])
  }
  model.fields.push(field)
}

/**
 * Collects the columns that a migration CHECK constraint names, as
 * `table\0column` keys.
 */
export function checkedColumns(sql) {
  const checked = new Set()
  const withoutComments = sql.replace(/--[^\n]*/g, '')
  for (const statement of withoutComments.split(';')) {
    if (!/\bCHECK\s*\(/i.test(statement)) continue
    const table = statement.match(
      /(?:ALTER\s+TABLE|CREATE\s+TABLE)(?:\s+(?:ONLY|IF\s+NOT\s+EXISTS|IF\s+EXISTS))*\s+(?:"?public"?\.)?"?([A-Za-z0-9_]+)"?/i
    )?.[1]
    if (!table) continue
    let rest = statement
    for (;;) {
      const at = rest.search(/\bCHECK\s*\(/i)
      if (at === -1) break
      const body = balanced(
        rest.slice(at),
        rest.slice(at).match(/CHECK\s*\(/i)[0]
      )
      if (body === null) break
      const expression = body.replace(/'(?:[^']|'')*'/g, "''")
      for (const identifier of expression.matchAll(
        /"([^"]+)"|\b([a-z_][a-z0-9_]*)\b/gi
      ))
        checked.add(`${table}\0${identifier[1] ?? identifier[2]}`)
      rest = rest.slice(at + 5)
    }
  }
  return checked
}

function tenantColumnOf(model) {
  return TENANT_COLUMNS.find((column) =>
    model.fields.some((field) => field.name === column && !field.relation)
  )
}

function hasLeadingIndex(model, columns) {
  const wanted = new Set(columns)
  return model.indexes.some((index) => {
    if (index.length < columns.length) return false
    const lead = index.slice(0, columns.length)
    return lead.every((column) => wanted.has(column))
  })
}

/**
 * Applies every rule. `models` come from `parseModels`; `migrationSql` is the
 * concatenated SQL of all migrations. Returns violations sorted by key.
 */
export function analyzeSchema(models, migrationSql) {
  const byName = new Map(models.map((model) => [model.name, model]))
  const forwardRelations = (model) =>
    model.fields.filter(
      (field) => field.relation?.fields && byName.has(field.type)
    )

  const owned = new Set(
    models
      .filter((model) => !TENANT_ROOT_MODELS.has(model.name))
      .filter((model) => tenantColumnOf(model))
      .map((model) => model.name)
  )
  for (let changed = true; changed;) {
    changed = false
    for (const model of models) {
      if (owned.has(model.name) || TENANT_ROOT_MODELS.has(model.name)) continue
      if (forwardRelations(model).some((field) => owned.has(field.type))) {
        owned.add(model.name)
        changed = true
      }
    }
  }

  const referenced = new Set()
  for (const model of models)
    for (const field of forwardRelations(model)) referenced.add(field.type)

  const checked = checkedColumns(migrationSql)
  const found = new Map()
  const add = (rule, model, subject, message) => {
    const key = subject
      ? `${rule}:${model.name}.${subject}`
      : `${rule}:${model.name}`
    found.set(key, { rule, key, origin: model.origin, message })
  }

  for (const model of models) {
    const tenantColumn = tenantColumnOf(model)
    if (owned.has(model.name) && !tenantColumn) {
      add(
        'tenant-column',
        model,
        '',
        `${model.name} is tenant-owned but has no tenant column`
      )
    }
    if (
      owned.has(model.name) &&
      tenantColumn &&
      referenced.has(model.name) &&
      !model.uniques.some(
        (columns) =>
          columns.length === 2 &&
          columns.includes(tenantColumn) &&
          columns.includes('id')
      )
    ) {
      add(
        'tenant-unique',
        model,
        '',
        `${model.name} is referenced but has no @@unique([${tenantColumn}, id])`
      )
    }

    for (const field of forwardRelations(model)) {
      const columns = field.relation.fields
      if (
        columns.length === 1 &&
        owned.has(model.name) &&
        owned.has(field.type)
      ) {
        add(
          'cross-tenant-fk',
          model,
          field.name,
          `${model.name}.${field.name} references ${field.type} by ${columns[0]} alone; use a composite key with the tenant column`
        )
      }
      if (
        !GLOBAL_REFERENCE_MODELS.has(field.type) &&
        !hasLeadingIndex(model, columns)
      ) {
        add(
          'fk-index',
          model,
          field.name,
          `${model.name}.${field.name} has no index that starts with (${columns.join(', ')})`
        )
      }
    }

    for (const field of model.fields) {
      if (field.relation || byName.has(field.type)) continue
      if (field.type === 'DateTime' && !field.timestamptz) {
        add(
          'timestamptz',
          model,
          field.name,
          `${model.name}.${field.name} is DateTime without @db.Timestamptz(3)`
        )
      }
      if (field.type === 'Float') {
        add('float', model, field.name, `${model.name}.${field.name} is Float`)
      }
      if (
        field.type === 'Int' &&
        !field.list &&
        (/[a-z0-9]At$/.test(field.name) || /_at$/.test(field.column))
      ) {
        add(
          'integer-at',
          model,
          field.name,
          `${model.name}.${field.name} is an Int timestamp; use BigInt Unix seconds`
        )
      }
      if (
        field.type === 'String' &&
        !field.list &&
        STATE_NAME.test(field.name) &&
        !checked.has(`${model.table}\0${field.column}`)
      ) {
        add(
          'state-check',
          model,
          field.name,
          `${model.name}.${field.name} has no CHECK constraint in the migrations`
        )
      }
    }
  }
  return [...found.values()].sort((a, b) =>
    a.key < b.key ? -1 : a.key > b.key ? 1 : 0
  )
}

function groupByRule(violations) {
  const grouped = {}
  for (const rule of RULES) {
    const keys = violations.filter((v) => v.rule === rule).map((v) => v.key)
    if (keys.length > 0) grouped[rule] = keys
  }
  return grouped
}

/** Baseline file content for the current violations. */
export function buildBaseline(violations) {
  return {
    schema: groupByRule(violations.filter((v) => v.origin === 'schema')),
    extensions: groupByRule(violations.filter((v) => v.origin === 'extension')),
  }
}

/**
 * Compares violations with a baseline. `checkExtensions` is false when no
 * extension schema was read, so its baseline entries cannot be judged.
 */
export function compareToBaseline(violations, baseline, checkExtensions) {
  const allowed = new Set()
  const allowedExtension = new Set()
  for (const keys of Object.values(baseline.schema ?? {}))
    for (const key of keys) allowed.add(key)
  for (const keys of Object.values(baseline.extensions ?? {}))
    for (const key of keys) allowedExtension.add(key)

  const fresh = violations.filter(
    (v) => !(v.origin === 'schema' ? allowed : allowedExtension).has(v.key)
  )
  const current = new Set(violations.map((v) => v.key))
  const stale = [
    ...[...allowed].filter((key) => !current.has(key)),
    ...(checkExtensions
      ? [...allowedExtension].filter((key) => !current.has(key))
      : []),
  ]
  return { fresh, stale }
}

function readTree(directory, suffix) {
  return existsSync(directory)
    ? readdirSync(directory)
        .filter((name) => name.endsWith(suffix))
        .sort()
        .map((name) => readFileSync(path.join(directory, name), 'utf8'))
    : []
}

function readMigrations(directory) {
  if (!existsSync(directory)) return ''
  return readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(directory, entry.name, 'migration.sql'))
    .filter((file) => existsSync(file))
    .sort()
    .map((file) => readFileSync(file, 'utf8'))
    .join('\n')
}

/** Reads the schema from disk and returns the violations. */
export function loadAndAnalyze({ schemaDir, migrationsDir, extensionsDir }) {
  const models = readTree(schemaDir, '.prisma').flatMap((source) =>
    parseModels(source, 'schema')
  )
  let sql = readMigrations(migrationsDir)
  if (extensionsDir) {
    for (const source of readTree(extensionsDir, '.prisma'))
      models.push(...parseModels(source, 'extension'))
    sql += `\n${readMigrations(path.join(extensionsDir, 'migrations'))}`
  }
  return { models, violations: analyzeSchema(models, sql) }
}

function parseArguments(argv) {
  const options = {
    schemaDir: path.join(repositoryRoot, 'apps/api/prisma/schema'),
    migrationsDir: path.join(repositoryRoot, 'apps/api/prisma/migrations'),
    extensionsDir: process.env.PROJECTS_SCHEMA_EXTENSIONS_DIR || undefined,
    baselineFile: path.join(
      repositoryRoot,
      'scripts/database-schema-baseline.json'
    ),
    updateBaseline: false,
  }
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index]
    if (flag === '--update-baseline') options.updateBaseline = true
    else if (flag === '--schema-dir')
      options.schemaDir = path.resolve(argv[++index])
    else if (flag === '--migrations-dir')
      options.migrationsDir = path.resolve(argv[++index])
    else if (flag === '--extensions-dir')
      options.extensionsDir = path.resolve(argv[++index])
    else if (flag === '--baseline')
      options.baselineFile = path.resolve(argv[++index])
    else throw new Error(`Unknown option ${flag}`)
  }
  return options
}

/** Runs the check; returns the process exit code. */
export function run(argv, log = console) {
  const options = parseArguments(argv)
  const { violations } = loadAndAnalyze(options)

  if (options.updateBaseline) {
    writeFileSync(
      options.baselineFile,
      `${JSON.stringify(buildBaseline(violations), null, 2)}\n`
    )
    log.log(
      `check:database: baseline written with ${violations.length} violations.`
    )
    return 0
  }

  const baseline = existsSync(options.baselineFile)
    ? JSON.parse(readFileSync(options.baselineFile, 'utf8'))
    : { schema: {}, extensions: {} }
  const { fresh, stale } = compareToBaseline(
    violations,
    baseline,
    Boolean(options.extensionsDir)
  )

  for (const violation of fresh)
    log.error(`check:database: ${violation.key}\n  ${violation.message}`)
  for (const key of stale)
    log.error(
      `check:database: baseline entry ${key} no longer applies; run \`pnpm check:database --update-baseline\``
    )
  if (fresh.length > 0 || stale.length > 0) {
    log.error(
      `check:database: ${fresh.length} new violation(s), ${stale.length} stale baseline entr${stale.length === 1 ? 'y' : 'ies'}. Rules: .agents/rules/database-schema.md`
    )
    return 1
  }
  log.log(
    `check:database: ok (${violations.length} known violations in the baseline).`
  )
  return 0
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exitCode = run(process.argv.slice(2))
}
