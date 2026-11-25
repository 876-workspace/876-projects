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
 *   tenant-nullable   tenant column declared optional (`tenantId String?`)
 *   tenant-unique     tenant-owned model that another model references, without
 *                     `@@unique([tenantId, id])` (tenant column first)
 *   cross-tenant-fk   single-column relation between two tenant-owned models
 *   fk-index          relation whose foreign-key columns do not lead an index
 *   timestamptz       `DateTime` field without `@db.Timestamptz`
 *   float             `Float` field
 *   integer-at        `Int` field named `...At` (Unix seconds are `BigInt`)
 *   state-check       kind/status/state/role/visibility/type/scope/intent/
 *                     observed/risk/category/confidence column with no live
 *                     value-list `CHECK` in the migrations; tracks table,
 *                     column and constraint renames and drops
 *
 * Documented exemptions (never added to the baseline):
 *   - Place `// @schema-check-ignore <rule>: <reason>` on the line above a
 *     model or field in a `.prisma` file (reason is required).
 *   - Open media-type strings (`mimeType`, `contentType`, `mediaType`) are not
 *     finite state enums and are exempt from `state-check`.
 *   - `NULLABLE_GLOBAL_TENANT_COLUMNS` lists pre-existing hybrid global/tenant
 *     models whose nullable tenant column is enforced by a migration CHECK.
 *
 * Violations that existed when the check was introduced live in
 * `scripts/database-schema-baseline.json`. A violation outside the baseline
 * fails, and so does a baseline entry that no longer applies, so the baseline
 * only shrinks. `--update-baseline` rewrites it after violations are fixed and
 * refuses to add an entry unless `--accept-new` is also given, so a new
 * violation is never baselined by accident. Extension schemas are checked only
 * when `PROJECTS_SCHEMA_EXTENSIONS_DIR` (or `--extensions-dir`) names an
 * existing directory; an update that did not read them keeps their baseline
 * entries. Any schema or extension directory with no models is an error.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repositoryRoot = fileURLToPath(new URL('../', import.meta.url))

export const RULES = [
  'tenant-column',
  'tenant-nullable',
  'tenant-unique',
  'cross-tenant-fk',
  'fk-index',
  'timestamptz',
  'float',
  'integer-at',
  'state-check',
]
const RULE_SET = new Set(RULES)

const TENANT_COLUMNS = ['tenantId', 'organizationId']
const TENANT_ROOT_MODELS = new Set(['Tenant'])
/** Small global reference tables a foreign key may point at without an index. */
const GLOBAL_REFERENCE_MODELS = new Set()
/** Open-vocabulary string fields that happen to end in `Type` (e.g. IANA media types). */
const OPEN_STRING_FIELDS = new Set(['mimeType', 'contentType', 'mediaType'])
/**
 * Hybrid platform/tenant models whose tenant column intentionally allows NULL
 * for global/platform rows, enforced by a live migration CHECK constraint.
 */
const NULLABLE_GLOBAL_TENANT_COLUMNS = new Map([
  [
    'AiModelAlias.tenantId',
    'Global and harness aliases intentionally have NULL tenant_id, enforced by migration CHECK.',
  ],
  [
    'AiModelObservation.tenantId',
    'Global catalog observations intentionally have NULL tenant_id, enforced by migration CHECK.',
  ],
  [
    'GuidanceArtifact.organizationId',
    'Platform/system guidance intentionally has NULL organization_id, enforced by migration CHECK.',
  ],
])

const STATE_WORDS =
  'Kind|Status|State|Role|Visibility|Type|Scope|Intent|Observed|Risk|Category|Confidence'
const STATE_NAME = new RegExp(
  `^(${STATE_WORDS.toLowerCase()})$|[a-z0-9](${STATE_WORDS})$`
)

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

/** Parses `// @schema-check-ignore <rule>: <reason>` directives from a comment line. */
function parseIgnoreDirective(rawLine) {
  const match = rawLine.match(
    /^\s*\/\/\/?\s*@schema-check-ignore\s+([a-z-]+)\s*:\s*(\S.+)$/
  )
  if (!match) return null
  const [, rule, reason] = match
  if (!RULE_SET.has(rule) || !reason.trim()) return null
  return { rule, reason: reason.trim() }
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
  let pendingIgnores = new Set()
  for (const rawLine of source.split('\n')) {
    const directive = parseIgnoreDirective(rawLine)
    if (directive) {
      pendingIgnores.add(directive.rule)
      continue
    }
    const line = stripComment(rawLine)
    if (!current) {
      const start = line.match(/^\s*model\s+(\w+)\s*\{/)
      if (start) {
        current = {
          name: start[1],
          origin,
          table: start[1],
          fields: [],
          indexes: [],
          uniques: [],
          ignores: pendingIgnores,
        }
        pendingIgnores = new Set()
      } else if (line.trim() !== '') {
        pendingIgnores = new Set()
      }
      continue
    }
    if (pending === '' && /^\s*\}/.test(line)) {
      models.push(current)
      current = null
      pendingIgnores = new Set()
      continue
    }
    if (line.trim() === '' && pending === '') {
      // Blank line breaks comment attachment, non-directive comment lines keep attachment.
      if (rawLine.trim() === '') pendingIgnores = new Set()
      continue
    }
    pending = pending === '' ? line.trim() : `${pending} ${line.trim()}`
    depth += depthChange(line)
    if (depth > 0) continue
    const statement = pending
    const ignores = pendingIgnores
    pending = ''
    depth = 0
    pendingIgnores = new Set()
    if (statement.startsWith('@@')) readBlockAttribute(current, statement)
    else readField(current, statement, ignores)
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

function readField(model, statement, ignores = new Set()) {
  const match = statement.match(
    /^(\w+)\s+(Unsupported\("[^"]*"\)|\w+)(\[\])?(\?)?(?:\s+(.*))?$/
  )
  if (!match) return
  const [, name, type, list, optional, attributes = ''] = match
  const field = {
    name,
    type,
    list: Boolean(list),
    optional: Boolean(optional),
    column: attributes.match(/@map\(\s*"([^"]+)"/)?.[1] ?? name,
    timestamptz: /@db\.Timestamptz/.test(attributes),
    relation: null,
    ignores,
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

// --- PostgreSQL SQL lexer and CHECK / DDL analyzer -------------------------

/**
 * Tokenizes PostgreSQL migration SQL: skips `--` and nested `/* ... *\/`
 * comments, preserves single-quoted, `E'...'`, and dollar-quoted strings
 * verbatim, preserves case of `"quoted"` identifiers, and folds unquoted words
 * to lowercase per PostgreSQL rules.
 */
export function tokenizeSql(sql) {
  const tokens = []
  let i = 0
  const n = sql.length
  while (i < n) {
    const ch = sql[i]
    // Whitespace
    if (ch <= ' ') {
      i += 1
      continue
    }
    // Line comment
    if (ch === '-' && sql[i + 1] === '-') {
      i += 2
      while (i < n && sql[i] !== '\n') i += 1
      continue
    }
    // Block comment (PostgreSQL supports nesting)
    if (ch === '/' && sql[i + 1] === '*') {
      i += 2
      let depth = 1
      while (i < n && depth > 0) {
        if (sql[i] === '/' && sql[i + 1] === '*') {
          depth += 1
          i += 2
        } else if (sql[i] === '*' && sql[i + 1] === '/') {
          depth -= 1
          i += 2
        } else {
          i += 1
        }
      }
      continue
    }
    // Dollar-quoted string ($tag$...$tag$ or $$...$$)
    if (ch === '$') {
      const tagMatch = sql.slice(i).match(/^\$([A-Za-z_][A-Za-z0-9_]*)?\$/)
      if (tagMatch) {
        const delim = tagMatch[0]
        const start = i + delim.length
        const end = sql.indexOf(delim, start)
        if (end === -1) {
          tokens.push({ type: 'string', value: sql.slice(start) })
          i = n
        } else {
          tokens.push({ type: 'string', value: sql.slice(start, end) })
          i = end + delim.length
        }
        continue
      }
    }
    // Escape / typed string literals: E'...', B'...', X'...'
    if (
      (ch === 'E' ||
        ch === 'e' ||
        ch === 'B' ||
        ch === 'b' ||
        ch === 'X' ||
        ch === 'x') &&
      sql[i + 1] === "'"
    ) {
      const escape = ch === 'E' || ch === 'e'
      i += 2
      let value = ''
      while (i < n) {
        if (escape && sql[i] === '\\' && i + 1 < n) {
          value += sql[i + 1]
          i += 2
        } else if (sql[i] === "'") {
          if (sql[i + 1] === "'") {
            value += "'"
            i += 2
          } else {
            i += 1
            break
          }
        } else {
          value += sql[i]
          i += 1
        }
      }
      tokens.push({ type: 'string', value })
      continue
    }
    // Single-quoted string literal
    if (ch === "'") {
      i += 1
      let value = ''
      while (i < n) {
        if (sql[i] === "'") {
          if (sql[i + 1] === "'") {
            value += "'"
            i += 2
          } else {
            i += 1
            break
          }
        } else {
          value += sql[i]
          i += 1
        }
      }
      tokens.push({ type: 'string', value })
      continue
    }
    // Double-quoted identifier (exact case preserved)
    if (ch === '"') {
      i += 1
      let value = ''
      while (i < n) {
        if (sql[i] === '"') {
          if (sql[i + 1] === '"') {
            value += '"'
            i += 2
          } else {
            i += 1
            break
          }
        } else {
          value += sql[i]
          i += 1
        }
      }
      tokens.push({ type: 'ident', value, quoted: true })
      continue
    }
    // Unquoted identifier / keyword (folded to lowercase per PostgreSQL)
    if (/[A-Za-z_]/.test(ch)) {
      const start = i
      i += 1
      while (i < n && /[A-Za-z0-9_$]/.test(sql[i])) i += 1
      const raw = sql.slice(start, i)
      tokens.push({
        type: 'word',
        value: raw.toLowerCase(),
        upper: raw.toUpperCase(),
        quoted: false,
      })
      continue
    }
    // Number literal
    if (/[0-9]/.test(ch)) {
      const start = i
      i += 1
      while (i < n && /[0-9.]/.test(sql[i])) i += 1
      tokens.push({ type: 'number', value: sql.slice(start, i) })
      continue
    }
    // Multi-character operators
    const two = sql.slice(i, i + 2)
    if (
      two === '::' ||
      two === '<>' ||
      two === '!=' ||
      two === '<=' ||
      two === '>=' ||
      two === '||' ||
      two === '~*' ||
      two === '!~'
    ) {
      if (two === '!~' && sql[i + 2] === '*') {
        tokens.push({ type: 'punct', value: '!~*' })
        i += 3
      } else {
        tokens.push({ type: 'punct', value: two })
        i += 2
      }
      continue
    }
    tokens.push({ type: 'punct', value: ch })
    i += 1
  }
  return tokens
}

const isKw = (tok, word) => tok?.type === 'word' && tok.upper === word
const isPunct = (tok, value) => tok?.type === 'punct' && tok.value === value
const identName = (tok) =>
  tok && (tok.type === 'ident' || tok.type === 'word') ? tok.value : null

function splitStatements(tokens) {
  const statements = []
  let current = []
  let depth = 0
  for (const tok of tokens) {
    if (isPunct(tok, '(')) depth += 1
    else if (isPunct(tok, ')') && depth > 0) depth -= 1
    if (depth === 0 && isPunct(tok, ';')) {
      if (current.length > 0) statements.push(current)
      current = []
    } else {
      current.push(tok)
    }
  }
  if (current.length > 0) statements.push(current)
  return statements
}

function splitTopLevelCommas(tokens) {
  const parts = []
  let current = []
  let depth = 0
  let bracketDepth = 0
  for (const tok of tokens) {
    if (isPunct(tok, '(')) depth += 1
    else if (isPunct(tok, ')') && depth > 0) depth -= 1
    else if (isPunct(tok, '[')) bracketDepth += 1
    else if (isPunct(tok, ']') && bracketDepth > 0) bracketDepth -= 1
    if (depth === 0 && bracketDepth === 0 && isPunct(tok, ',')) {
      parts.push(current)
      current = []
    } else {
      current.push(tok)
    }
  }
  if (current.length > 0) parts.push(current)
  return parts
}

function readParenGroup(tokens, openPos) {
  if (!isPunct(tokens[openPos], '(')) return null
  let depth = 1
  for (let i = openPos + 1; i < tokens.length; i += 1) {
    if (isPunct(tokens[i], '(')) depth += 1
    else if (isPunct(tokens[i], ')')) {
      depth -= 1
      if (depth === 0)
        return { inner: tokens.slice(openPos + 1, i), nextPos: i + 1 }
    }
  }
  return null
}

function readTableName(tokens, pos) {
  const first = identName(tokens[pos])
  if (!first) return null
  if (isPunct(tokens[pos + 1], '.') && identName(tokens[pos + 2])) {
    return { table: identName(tokens[pos + 2]), nextPos: pos + 3 }
  }
  return { table: first, nextPos: pos + 1 }
}

const SQL_NON_COLUMN_WORDS = new Set([
  'AND',
  'OR',
  'NOT',
  'IN',
  'IS',
  'NULL',
  'TRUE',
  'FALSE',
  'UNKNOWN',
  'ANY',
  'SOME',
  'ALL',
  'ARRAY',
  'BETWEEN',
  'SYMMETRIC',
  'CASE',
  'WHEN',
  'THEN',
  'ELSE',
  'END',
  'CAST',
  'AS',
  'DISTINCT',
  'FROM',
  'LIKE',
  'ILIKE',
  'SIMILAR',
  'TO',
  'ESCAPE',
  'TEXT',
  'VARCHAR',
  'CHARACTER',
  'VARYING',
  'CHAR',
  'INT',
  'INTEGER',
  'BIGINT',
  'SMALLINT',
  'BOOLEAN',
  'BOOL',
  'NUMERIC',
  'DECIMAL',
  'DOUBLE',
  'PRECISION',
  'REAL',
  'TIMESTAMPTZ',
  'TIMESTAMP',
  'WITHOUT',
  'WITH',
  'TIME',
  'ZONE',
  'UUID',
  'JSON',
  'JSONB',
  'BYTEA',
])

function skipTypeCast(tokens, pos) {
  while (isPunct(tokens[pos], '::')) {
    pos += 1
    while (
      pos < tokens.length &&
      (tokens[pos].type === 'word' || tokens[pos].type === 'ident')
    ) {
      const upper = tokens[pos].upper
      // Stop before comparison or boolean keywords that follow a type name
      if (
        tokens[pos].type === 'word' &&
        (upper === 'AND' ||
          upper === 'OR' ||
          upper === 'IN' ||
          upper === 'NOT' ||
          upper === 'IS' ||
          upper === 'BETWEEN' ||
          upper === 'LIKE' ||
          upper === 'ILIKE' ||
          upper === 'SIMILAR' ||
          upper === 'THEN' ||
          upper === 'ELSE' ||
          upper === 'END')
      )
        break
      pos += 1
      if (isPunct(tokens[pos], '(')) {
        const group = readParenGroup(tokens, pos)
        if (!group) break
        pos = group.nextPos
      }
      while (isPunct(tokens[pos], '[') && isPunct(tokens[pos + 1], ']'))
        pos += 2
      // Multi-word SQL type names like `character varying`, `double precision`, `timestamp with time zone`
      const nextUpper = tokens[pos]?.type === 'word' ? tokens[pos].upper : null
      if (
        nextUpper !== 'VARYING' &&
        nextUpper !== 'PRECISION' &&
        nextUpper !== 'WITH' &&
        nextUpper !== 'WITHOUT' &&
        nextUpper !== 'TIME' &&
        nextUpper !== 'ZONE'
      )
        break
    }
  }
  return pos
}

const VALUE_EXPR_STOP_WORDS = new Set([
  'AND',
  'OR',
  'IN',
  'NOT',
  'IS',
  'BETWEEN',
  'LIKE',
  'ILIKE',
  'SIMILAR',
  'THEN',
  'ELSE',
  'WHEN',
  'END',
])

const COMPARISON_OPS = new Set([
  '=',
  '<>',
  '!=',
  '<',
  '>',
  '<=',
  '>=',
  '~',
  '~*',
  '!~',
  '!~*',
])

function isScalarLiteralTokens(tokens) {
  if (tokens.length === 0) return false
  let pos = 0
  if (isPunct(tokens[pos], '+') || isPunct(tokens[pos], '-')) pos += 1
  const tok = tokens[pos]
  if (!tok) return false
  const isLit =
    tok.type === 'string' ||
    tok.type === 'number' ||
    isKw(tok, 'TRUE') ||
    isKw(tok, 'FALSE')
  if (!isLit) return false
  pos += 1
  pos = skipTypeCast(tokens, pos)
  return pos === tokens.length
}

/**
 * Extracts a single bare column identifier from an expression (allowing
 * wrapping parentheses and type casts like `("status")::text` or
 * `CAST("status" AS text)`). Returns null for anything else.
 */
function extractSingleColumn(tokens) {
  let slice = tokens
  for (;;) {
    if (slice.length === 0) return null
    // Strip trailing ::type casts
    let end = slice.length
    if (slice.length >= 2) {
      let check = 0
      if (isPunct(slice[0], '(')) {
        const grp = readParenGroup(slice, 0)
        if (grp && skipTypeCast(slice, grp.nextPos) === slice.length) {
          slice = grp.inner
          continue
        }
      } else if (isKw(slice[0], 'CAST') && isPunct(slice[1], '(')) {
        const grp = readParenGroup(slice, 1)
        if (grp && skipTypeCast(slice, grp.nextPos) === slice.length) {
          const asIndex = grp.inner.findIndex((t) => isKw(t, 'AS'))
          if (asIndex > 0) {
            slice = grp.inner.slice(0, asIndex)
            continue
          }
        }
      } else if (
        (slice[0].type === 'ident' || slice[0].type === 'word') &&
        skipTypeCast(slice, 1) === end
      ) {
        check = 1
      }
      if (check === 1) {
        const tok = slice[0]
        if (tok.type === 'word' && SQL_NON_COLUMN_WORDS.has(tok.upper))
          return null
        return tok.value
      }
    }
    if (slice.length === 1) {
      const tok = slice[0]
      if (tok.type === 'ident') return tok.value
      if (tok.type === 'word' && !SQL_NON_COLUMN_WORDS.has(tok.upper))
        return tok.value
    }
    return null
  }
}

/** True when `tokens` is a non-empty literal array (`ARRAY['a','b']` or `'{a,b}'::text[]`). */
function isLiteralArrayTokens(tokens) {
  if (tokens.length === 0) return false
  // Unwrap outer parens
  if (isPunct(tokens[0], '(')) {
    const grp = readParenGroup(tokens, 0)
    if (grp && skipTypeCast(tokens, grp.nextPos) === tokens.length)
      return isLiteralArrayTokens(grp.inner)
  }
  if (tokens[0].type === 'string' && skipTypeCast(tokens, 1) === tokens.length)
    return true
  if (isKw(tokens[0], 'ARRAY') && isPunct(tokens[1], '[')) {
    let depth = 1
    let close = -1
    for (let i = 2; i < tokens.length; i += 1) {
      if (isPunct(tokens[i], '[')) depth += 1
      else if (isPunct(tokens[i], ']')) {
        depth -= 1
        if (depth === 0) {
          close = i
          break
        }
      }
    }
    if (close === -1) return false
    if (skipTypeCast(tokens, close + 1) !== tokens.length) return false
    const items = splitTopLevelCommas(tokens.slice(2, close))
    return items.length > 0 && items.every(isScalarLiteralTokens)
  }
  return false
}

const emptyFacts = () => ({ valueList: new Set(), isNull: new Set() })

function isComparisonFollow(tokens, pos) {
  const tok = tokens[pos]
  if (!tok) return false
  if (tok.type === 'punct' && COMPARISON_OPS.has(tok.value)) return true
  if (
    isKw(tok, 'IS') ||
    isKw(tok, 'IN') ||
    isKw(tok, 'BETWEEN') ||
    isKw(tok, 'LIKE') ||
    isKw(tok, 'ILIKE') ||
    isKw(tok, 'SIMILAR')
  )
    return true
  if (isKw(tok, 'NOT')) {
    const next = tokens[pos + 1]
    return (
      isKw(next, 'IN') ||
      isKw(next, 'BETWEEN') ||
      isKw(next, 'LIKE') ||
      isKw(next, 'ILIKE') ||
      isKw(next, 'SIMILAR')
    )
  }
  return false
}

/**
 * Sound propositional analyzer for a SQL CHECK boolean expression:
 * - `A AND B` combines constrained columns from both sides.
 * - `A OR B` keeps a column only when EVERY branch constrains it (or asserts
 *   `col IS NULL`) and at least one branch constrains it to a value list.
 * - `NOT (...)`, `CASE ...`, `<>`, `NOT IN`, non-literal `ANY(col)` yield none.
 */
function analyzeCheckExpression(tokens) {
  let pos = 0

  function peek(offset = 0) {
    return tokens[pos + offset]
  }

  function parseOr() {
    const branches = [parseAnd()]
    while (isKw(peek(), 'OR')) {
      pos += 1
      branches.push(parseAnd())
    }
    if (branches.length === 1) return branches[0]
    const valueList = new Set()
    const isNull = new Set()
    const candidates = new Set()
    for (const branch of branches) {
      for (const col of branch.valueList) candidates.add(col)
      for (const col of branch.isNull) candidates.add(col)
    }
    for (const col of candidates) {
      const coveredAll = branches.every(
        (b) => b.valueList.has(col) || b.isNull.has(col)
      )
      const hasValueList = branches.some((b) => b.valueList.has(col))
      if (coveredAll && hasValueList) valueList.add(col)
      if (branches.every((b) => b.isNull.has(col))) isNull.add(col)
    }
    return { valueList, isNull }
  }

  function parseAnd() {
    const first = parseNot()
    if (!isKw(peek(), 'AND')) return first
    const valueList = new Set(first.valueList)
    const isNull = new Set(first.isNull)
    while (isKw(peek(), 'AND')) {
      pos += 1
      const next = parseNot()
      for (const col of next.valueList) valueList.add(col)
      for (const col of next.isNull) isNull.add(col)
    }
    return { valueList, isNull }
  }

  function parseNot() {
    if (isKw(peek(), 'NOT')) {
      pos += 1
      parseNot()
      return emptyFacts()
    }
    return parsePrimary()
  }

  function readValueTokens() {
    const start = pos
    while (pos < tokens.length) {
      const tok = peek()
      if (!tok) break
      if (tok.type === 'word' && VALUE_EXPR_STOP_WORDS.has(tok.upper)) break
      if (tok.type === 'punct' && COMPARISON_OPS.has(tok.value)) break
      if (isPunct(tok, ')')) break
      if (isKw(tok, 'CASE')) {
        pos += 1
        let caseDepth = 1
        while (pos < tokens.length && caseDepth > 0) {
          if (isKw(peek(), 'CASE')) caseDepth += 1
          else if (isKw(peek(), 'END')) caseDepth -= 1
          else if (isPunct(peek(), '(')) {
            const grp = readParenGroup(tokens, pos)
            if (grp) {
              pos = grp.nextPos
              continue
            }
          }
          pos += 1
        }
        continue
      }
      if (isPunct(tok, '(')) {
        const grp = readParenGroup(tokens, pos)
        if (!grp) {
          pos += 1
          break
        }
        pos = grp.nextPos
        continue
      }
      if (isPunct(tok, '[')) {
        let depth = 1
        pos += 1
        while (pos < tokens.length && depth > 0) {
          if (isPunct(peek(), '[')) depth += 1
          else if (isPunct(peek(), ']')) depth -= 1
          pos += 1
        }
        continue
      }
      if (isPunct(tok, '::')) {
        pos = skipTypeCast(tokens, pos)
        continue
      }
      pos += 1
    }
    return tokens.slice(start, pos)
  }

  function parsePrimary() {
    if (pos >= tokens.length) return emptyFacts()
    // Parenthesized sub-expression or parenthesized LHS of a comparison
    if (isPunct(peek(), '(')) {
      const grp = readParenGroup(tokens, pos)
      if (!grp) {
        pos += 1
        return emptyFacts()
      }
      const afterCast = skipTypeCast(tokens, grp.nextPos)
      if (!isComparisonFollow(tokens, afterCast)) {
        pos = afterCast
        return analyzeCheckExpression(grp.inner)
      }
      // Fall through to comparison parser (e.g. `("status")::text = ANY(...)` or `(a IS NULL) = (b IS NULL)`).
    }
    return parseComparison()
  }

  function parseComparison() {
    const lhs = readValueTokens()
    if (lhs.length === 0) {
      if (pos < tokens.length && !isPunct(peek(), ')')) pos += 1
      return emptyFacts()
    }
    const lhsCol = extractSingleColumn(lhs)
    const lhsLit = isScalarLiteralTokens(lhs)

    // IS [NOT] NULL / IS [NOT] DISTINCT FROM <rhs> / IS [NOT] TRUE|FALSE|UNKNOWN
    if (isKw(peek(), 'IS')) {
      pos += 1
      let negated = false
      if (isKw(peek(), 'NOT')) {
        negated = true
        pos += 1
      }
      if (isKw(peek(), 'NULL')) {
        pos += 1
        if (!negated && lhsCol)
          return { valueList: new Set(), isNull: new Set([lhsCol]) }
        return emptyFacts()
      }
      if (isKw(peek(), 'DISTINCT') && isKw(peek(1), 'FROM')) {
        pos += 2
        readValueTokens()
        return emptyFacts()
      }
      if (
        isKw(peek(), 'TRUE') ||
        isKw(peek(), 'FALSE') ||
        isKw(peek(), 'UNKNOWN')
      ) {
        pos += 1
        return emptyFacts()
      }
      return emptyFacts()
    }

    // Optional NOT before IN / BETWEEN / LIKE / ILIKE / SIMILAR
    let negated = false
    if (isKw(peek(), 'NOT')) {
      negated = true
      pos += 1
    }

    if (isKw(peek(), 'IN')) {
      pos += 1
      const grp = readParenGroup(tokens, pos)
      if (!grp) return emptyFacts()
      pos = grp.nextPos
      if (!negated && lhsCol) {
        const items = splitTopLevelCommas(grp.inner)
        if (items.length > 0 && items.every(isScalarLiteralTokens))
          return { valueList: new Set([lhsCol]), isNull: new Set() }
      }
      return emptyFacts()
    }

    if (isKw(peek(), 'BETWEEN')) {
      pos += 1
      if (isKw(peek(), 'SYMMETRIC')) pos += 1
      readValueTokens()
      if (isKw(peek(), 'AND')) {
        pos += 1
        readValueTokens()
      }
      return emptyFacts()
    }

    if (isKw(peek(), 'LIKE') || isKw(peek(), 'ILIKE')) {
      pos += 1
      readValueTokens()
      if (isKw(peek(), 'ESCAPE')) {
        pos += 1
        readValueTokens()
      }
      return emptyFacts()
    }

    if (isKw(peek(), 'SIMILAR') && isKw(peek(1), 'TO')) {
      pos += 2
      readValueTokens()
      if (isKw(peek(), 'ESCAPE')) {
        pos += 1
        readValueTokens()
      }
      return emptyFacts()
    }

    if (negated) return emptyFacts()

    const op = peek()
    if (op?.type === 'punct' && COMPARISON_OPS.has(op.value)) {
      pos += 1
      // `col = ANY (...)` / `col = SOME (...)` / `col op ALL (...)`
      if (isKw(peek(), 'ANY') || isKw(peek(), 'SOME') || isKw(peek(), 'ALL')) {
        const quant = peek().upper
        pos += 1
        const grp = readParenGroup(tokens, pos)
        if (!grp) return emptyFacts()
        pos = grp.nextPos
        if (
          op.value === '=' &&
          (quant === 'ANY' || quant === 'SOME') &&
          lhsCol &&
          isLiteralArrayTokens(grp.inner)
        )
          return { valueList: new Set([lhsCol]), isNull: new Set() }
        return emptyFacts()
      }
      const rhs = readValueTokens()
      if (op.value === '=') {
        if (lhsCol && isScalarLiteralTokens(rhs))
          return { valueList: new Set([lhsCol]), isNull: new Set() }
        const rhsCol = extractSingleColumn(rhs)
        if (lhsLit && rhsCol)
          return { valueList: new Set([rhsCol]), isNull: new Set() }
      }
      return emptyFacts()
    }

    return emptyFacts()
  }

  return parseOr()
}

function mentionedIdentifiers(tokens) {
  const names = new Set()
  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i]
    if (isPunct(tokens[i - 1], '::')) continue
    if (isPunct(tokens[i + 1], '(')) continue
    if (tok.type === 'ident') names.add(tok.value)
    else if (tok.type === 'word' && !SQL_NON_COLUMN_WORDS.has(tok.upper))
      names.add(tok.value)
  }
  return names
}

function allocateUnnamedConstraint(tableMap, base) {
  if (!tableMap.has(base)) return base
  for (let n = 1; ; n += 1) {
    const candidate = `${base}${n}`
    if (!tableMap.has(candidate)) return candidate
  }
}

/** Extracts all CHECK constraints inside a token slice (column def or table constraint). */
function extractChecksFromClause(clauseTokens, table, inlineColumn, tableMap) {
  const found = []
  for (let i = 0; i < clauseTokens.length; i += 1) {
    if (!isKw(clauseTokens[i], 'CHECK') || !isPunct(clauseTokens[i + 1], '('))
      continue
    const grp = readParenGroup(clauseTokens, i + 1)
    if (!grp) break
    let explicitName = null
    if (i >= 2 && isKw(clauseTokens[i - 2], 'CONSTRAINT'))
      explicitName = identName(clauseTokens[i - 1])
    const columns = analyzeCheckExpression(grp.inner).valueList
    const mentioned = mentionedIdentifiers(grp.inner)
    let name = explicitName
    if (!name) {
      const single =
        inlineColumn ??
        (columns.size === 1
          ? [...columns][0]
          : mentioned.size === 1
            ? [...mentioned][0]
            : null)
      const base = single ? `${table}_${single}_check` : `${table}_check`
      name = allocateUnnamedConstraint(tableMap, base)
    }
    found.push({ name, columns, mentioned })
    // Reserve immediately so multiple unnamed CHECKs in one clause do not collide.
    tableMap.set(name, { columns, mentioned })
    i = grp.nextPos - 1
  }
  return found
}

const TABLE_CONSTRAINT_STARTERS = new Set([
  'CONSTRAINT',
  'CHECK',
  'PRIMARY',
  'UNIQUE',
  'FOREIGN',
  'EXCLUDE',
])

/**
 * Collects both:
 *   - `valueList`: `table\0column` keys whose live CHECK limits the column to a value list
 *   - `mentioned`: `table\0column` keys referenced by any live CHECK (used to verify
 *     hybrid global/tenant nullable-tenant exemptions)
 *
 * Tracks migrations in order across `CREATE TABLE`, `ALTER TABLE` (ADD/DROP
 * CONSTRAINT, ADD/DROP [COLUMN], RENAME TO, RENAME [COLUMN], RENAME CONSTRAINT),
 * and `DROP TABLE`.
 */
function analyzeMigrationChecks(sql) {
  /** `table` -> Map<constraintName, { columns: Set<string>, mentioned: Set<string> }> */
  const live = new Map()
  const getTableMap = (table) => {
    let map = live.get(table)
    if (!map) {
      map = new Map()
      live.set(table, map)
    }
    return map
  }

  for (const stmt of splitStatements(tokenizeSql(sql))) {
    // DROP TABLE [IF EXISTS] t1 [, t2 ...]
    if (isKw(stmt[0], 'DROP') && isKw(stmt[1], 'TABLE')) {
      let pos = 2
      if (isKw(stmt[pos], 'IF') && isKw(stmt[pos + 1], 'EXISTS')) pos += 2
      for (const part of splitTopLevelCommas(stmt.slice(pos))) {
        const parsed = readTableName(part, 0)
        if (parsed) live.delete(parsed.table)
      }
      continue
    }

    // CREATE [TEMP|TEMPORARY|UNLOGGED|GLOBAL|LOCAL] TABLE [IF NOT EXISTS] <table> (...)
    let pos = 0
    if (isKw(stmt[pos], 'CREATE')) {
      pos += 1
      while (
        isKw(stmt[pos], 'TEMP') ||
        isKw(stmt[pos], 'TEMPORARY') ||
        isKw(stmt[pos], 'UNLOGGED') ||
        isKw(stmt[pos], 'GLOBAL') ||
        isKw(stmt[pos], 'LOCAL')
      )
        pos += 1
      if (!isKw(stmt[pos], 'TABLE')) continue
      pos += 1
      if (
        isKw(stmt[pos], 'IF') &&
        isKw(stmt[pos + 1], 'NOT') &&
        isKw(stmt[pos + 2], 'EXISTS')
      )
        pos += 3
      const parsed = readTableName(stmt, pos)
      if (!parsed) continue
      const table = parsed.table
      const grp = readParenGroup(stmt, parsed.nextPos)
      if (!grp) continue
      const tableMap = getTableMap(table)
      for (const item of splitTopLevelCommas(grp.inner)) {
        if (item.length === 0) continue
        const first = item[0]
        const isTableConstraint =
          first.type === 'word' && TABLE_CONSTRAINT_STARTERS.has(first.upper)
        const inlineColumn = isTableConstraint ? null : identName(first)
        extractChecksFromClause(item, table, inlineColumn, tableMap)
      }
      continue
    }

    // ALTER TABLE [IF EXISTS] [ONLY] <table> <actions...>
    if (isKw(stmt[0], 'ALTER') && isKw(stmt[1], 'TABLE')) {
      pos = 2
      while (
        isKw(stmt[pos], 'IF') ||
        isKw(stmt[pos], 'EXISTS') ||
        isKw(stmt[pos], 'ONLY')
      )
        pos += 1
      const parsed = readTableName(stmt, pos)
      if (!parsed) continue
      let table = parsed.table
      const actions = splitTopLevelCommas(stmt.slice(parsed.nextPos))
      for (const action of actions) {
        if (action.length === 0) continue

        // RENAME ...
        if (isKw(action[0], 'RENAME')) {
          if (isKw(action[1], 'TO')) {
            const next = identName(action[2])
            if (next && next !== table) {
              const oldMap = live.get(table)
              if (oldMap) {
                const targetMap = getTableMap(next)
                for (const [cName, entry] of oldMap) targetMap.set(cName, entry)
                live.delete(table)
              }
              table = next
            }
            continue
          }
          if (isKw(action[1], 'CONSTRAINT')) {
            const oldName = identName(action[2])
            if (oldName && isKw(action[3], 'TO')) {
              const newName = identName(action[4])
              const tableMap = live.get(table)
              if (newName && tableMap?.has(oldName)) {
                const entry = tableMap.get(oldName)
                tableMap.delete(oldName)
                tableMap.set(newName, entry)
              }
            }
            continue
          }
          // RENAME [COLUMN] <oldCol> TO <newCol>
          let rPos = isKw(action[1], 'COLUMN') ? 2 : 1
          const oldCol = identName(action[rPos])
          if (oldCol && isKw(action[rPos + 1], 'TO')) {
            const newCol = identName(action[rPos + 2])
            const tableMap = live.get(table)
            if (newCol && tableMap) {
              for (const entry of tableMap.values()) {
                if (entry.columns.delete(oldCol)) entry.columns.add(newCol)
                if (entry.mentioned.delete(oldCol)) entry.mentioned.add(newCol)
              }
            }
          }
          continue
        }

        // DROP CONSTRAINT [IF EXISTS] <name>
        if (isKw(action[0], 'DROP') && isKw(action[1], 'CONSTRAINT')) {
          let dPos = 2
          if (isKw(action[dPos], 'IF') && isKw(action[dPos + 1], 'EXISTS'))
            dPos += 2
          const cName = identName(action[dPos])
          if (cName) live.get(table)?.delete(cName)
          continue
        }

        // DROP [COLUMN] [IF EXISTS] <colName>
        if (isKw(action[0], 'DROP')) {
          let dPos = isKw(action[1], 'COLUMN') ? 2 : 1
          if (isKw(action[dPos], 'IF') && isKw(action[dPos + 1], 'EXISTS'))
            dPos += 2
          const colName = identName(action[dPos])
          const tableMap = live.get(table)
          if (colName && tableMap) {
            for (const [cName, entry] of [...tableMap.entries()]) {
              if (entry.mentioned.has(colName) || entry.columns.has(colName))
                tableMap.delete(cName)
            }
          }
          continue
        }

        // ADD [COLUMN] / ADD [CONSTRAINT <name>] CHECK (...)
        if (isKw(action[0], 'ADD')) {
          const tableMap = getTableMap(table)
          let inlineColumn = null
          if (isKw(action[1], 'COLUMN')) {
            let aPos = 2
            if (
              isKw(action[aPos], 'IF') &&
              isKw(action[aPos + 1], 'NOT') &&
              isKw(action[aPos + 2], 'EXISTS')
            )
              aPos += 3
            inlineColumn = identName(action[aPos])
          } else if (
            action[1] &&
            !(
              action[1].type === 'word' &&
              TABLE_CONSTRAINT_STARTERS.has(action[1].upper)
            )
          ) {
            let aPos = 1
            if (
              isKw(action[aPos], 'IF') &&
              isKw(action[aPos + 1], 'NOT') &&
              isKw(action[aPos + 2], 'EXISTS')
            )
              aPos += 3
            inlineColumn = identName(action[aPos])
          }
          extractChecksFromClause(action, table, inlineColumn, tableMap)
        }
      }
    }
  }

  const valueList = new Set()
  const mentioned = new Set()
  for (const [table, tableMap] of live) {
    for (const entry of tableMap.values()) {
      for (const col of entry.columns) valueList.add(`${table}\0${col}`)
      for (const col of entry.mentioned) mentioned.add(`${table}\0${col}`)
    }
  }
  return { valueList, mentioned }
}

/**
 * Collects the columns that a live migration CHECK constraint limits to a
 * value list, as `table\0column` keys.
 */
export function checkedColumns(sql) {
  return analyzeMigrationChecks(sql).valueList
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

  const checks = analyzeMigrationChecks(migrationSql)
  const checked = checks.valueList
  const found = new Map()
  const add = (rule, model, subject, message) => {
    const key = subject
      ? `${rule}:${model.name}.${subject}`
      : `${rule}:${model.name}`
    found.set(key, { rule, key, origin: model.origin, message })
  }

  for (const model of models) {
    const tenantColumn = tenantColumnOf(model)
    const tenantField = tenantColumn
      ? model.fields.find((field) => field.name === tenantColumn)
      : null
    if (
      owned.has(model.name) &&
      !tenantColumn &&
      !model.ignores.has('tenant-column')
    ) {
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
      tenantField?.optional &&
      !model.ignores.has('tenant-nullable') &&
      !tenantField.ignores.has('tenant-nullable') &&
      !(
        NULLABLE_GLOBAL_TENANT_COLUMNS.has(`${model.name}.${tenantColumn}`) &&
        checks.mentioned.has(`${model.table}\0${tenantField.column}`)
      )
    ) {
      add(
        'tenant-nullable',
        model,
        tenantColumn,
        `${model.name}.${tenantColumn} is optional; a tenant-owned row must name its tenant`
      )
    }
    if (
      owned.has(model.name) &&
      tenantColumn &&
      referenced.has(model.name) &&
      !model.ignores.has('tenant-unique') &&
      !model.uniques.some(
        (columns) =>
          columns.length === 2 &&
          columns[0] === tenantColumn &&
          columns[1] === 'id'
      )
    ) {
      add(
        'tenant-unique',
        model,
        '',
        `${model.name} is referenced but has no @@unique([${tenantColumn}, id]) with the tenant column first`
      )
    }

    for (const field of forwardRelations(model)) {
      const columns = field.relation.fields
      if (
        columns.length === 1 &&
        owned.has(model.name) &&
        owned.has(field.type) &&
        !field.ignores.has('cross-tenant-fk')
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
        !field.ignores.has('fk-index') &&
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
      if (
        field.type === 'DateTime' &&
        !field.timestamptz &&
        !field.ignores.has('timestamptz')
      ) {
        add(
          'timestamptz',
          model,
          field.name,
          `${model.name}.${field.name} is DateTime without @db.Timestamptz(3)`
        )
      }
      if (field.type === 'Float' && !field.ignores.has('float')) {
        add('float', model, field.name, `${model.name}.${field.name} is Float`)
      }
      if (
        field.type === 'Int' &&
        !field.list &&
        !field.ignores.has('integer-at') &&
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
        !OPEN_STRING_FIELDS.has(field.name) &&
        !field.ignores.has('state-check') &&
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

/** Every key in a baseline file, as `schema:<key>` or `extensions:<key>`. */
export function baselineKeys(baseline) {
  const keys = new Set()
  for (const section of ['schema', 'extensions'])
    for (const list of Object.values(baseline[section] ?? {}))
      for (const key of list) keys.add(`${section}:${key}`)
  return keys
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
  if (!existsSync(directory))
    throw new Error(`Schema directory does not exist: ${directory}`)
  return readdirSync(directory)
    .filter((name) => name.endsWith(suffix))
    .sort()
    .map((name) => readFileSync(path.join(directory, name), 'utf8'))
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
  if (models.length === 0)
    throw new Error(`No Prisma models found in ${schemaDir}`)
  let sql = readMigrations(migrationsDir)
  if (extensionsDir) {
    const extensionModels = readTree(extensionsDir, '.prisma').flatMap(
      (source) => parseModels(source, 'extension')
    )
    if (extensionModels.length === 0)
      throw new Error(`No Prisma models found in ${extensionsDir}`)
    models.push(...extensionModels)
    sql += `\n${readMigrations(path.join(extensionsDir, 'migrations'))}`
  }
  return { models, violations: analyzeSchema(models, sql) }
}

function parseArguments(argv, env = process.env) {
  const options = {
    schemaDir: path.join(repositoryRoot, 'apps/api/prisma/schema'),
    migrationsDir: path.join(repositoryRoot, 'apps/api/prisma/migrations'),
    extensionsDir: env.PROJECTS_SCHEMA_EXTENSIONS_DIR || undefined,
    baselineFile: path.join(
      repositoryRoot,
      'scripts/database-schema-baseline.json'
    ),
    updateBaseline: false,
    acceptNew: false,
    requireExtensions: env.PROJECTS_SCHEMA_EXTENSIONS_REQUIRED === '1',
  }
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index]
    if (flag === '--update-baseline') options.updateBaseline = true
    else if (flag === '--accept-new') options.acceptNew = true
    else if (flag === '--require-extensions') options.requireExtensions = true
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

function readBaseline(file) {
  return existsSync(file)
    ? JSON.parse(readFileSync(file, 'utf8'))
    : { schema: {}, extensions: {} }
}

/** Runs the check; returns the process exit code. */
export function run(argv, log = console, env = process.env) {
  let options
  let violations
  try {
    options = parseArguments(argv, env)
    if (options.requireExtensions && !options.extensionsDir)
      throw new Error(
        'Extension schemas are required: set PROJECTS_SCHEMA_EXTENSIONS_DIR or pass --extensions-dir.'
      )
    ;({ violations } = loadAndAnalyze(options))
  } catch (error) {
    log.error(
      `check:database: ${error instanceof Error ? error.message : String(error)}`
    )
    return 1
  }
  const extensionsRead = Boolean(options.extensionsDir)
  const baseline = readBaseline(options.baselineFile)

  if (options.updateBaseline) {
    const next = buildBaseline(violations)
    // Entries for schemas that were not read cannot be judged, so they stay.
    if (!extensionsRead) next.extensions = baseline.extensions ?? {}
    const known = baselineKeys(baseline)
    const added = [...baselineKeys(next)].filter((key) => !known.has(key))
    if (added.length > 0 && !options.acceptNew) {
      for (const key of added) log.error(`check:database: new violation ${key}`)
      log.error(
        `check:database: ${added.length} violation(s) are not in the baseline. Fix them, or pass --accept-new to baseline violations that already existed.`
      )
      return 1
    }
    writeFileSync(options.baselineFile, `${JSON.stringify(next, null, 2)}\n`)
    log.log(
      `check:database: baseline written with ${baselineKeys(next).size} violations (${added.length} added).`
    )
    return 0
  }

  const { fresh, stale } = compareToBaseline(
    violations,
    baseline,
    extensionsRead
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
  if (!extensionsRead)
    log.log(
      'check:database: extension schemas were not checked (set PROJECTS_SCHEMA_EXTENSIONS_DIR to check them).'
    )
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
