import { constants } from 'node:fs'
import { open, readdir, realpath } from 'node:fs/promises'
import { resolve, relative, basename } from 'node:path'
import ts from 'typescript'
import { parse as parseYaml } from 'yaml'
import { HttpStatus } from '@876/projects/shared/core/types/errors'
import {
  collectSoftwareCatalog,
  docsCollectorSnapshotSchema,
  errorCatalogSnapshotSchema,
  mcpRegistrySnapshotSchema,
  openApiSnapshotSchema,
  schemaSnapshotSchema,
  statisticsSnapshotSchema,
  normalizeRepositoryPath,
  MAX_DOCS_SNAPSHOT_BYTES,
  type CollectSoftwareCatalogOutput,
  type DocsCollectorSnapshot,
  type DocsCollector,
  type ErrorCatalogSnapshot,
  type McpRegistrySnapshot,
  type SchemaSnapshot,
} from '@876/projects/contracts'
import { fingerprintJsonContract } from '@876/projects/fingerprints'
import {
  discoverTypescriptSdk,
  sdkReferenceSnapshot,
} from './discovery/typescript-sdk.js'

export async function readCollectorEntry(
  directory: string,
  path: string,
  maxBytes = 1048576
): Promise<string> {
  if (maxBytes < 1 || maxBytes > 8388608)
    throw new Error('Collector read bound must not exceed 8 MB.')
  normalizeRepositoryPath(path)
  if (/^\.env(?:\.|$)/i.test(basename(path)))
    throw new Error('Environment files are not collector inputs.')
  const root = await realpath(directory)
  const target = await realpath(resolve(root, path))
  const scoped = relative(root, target)
  if (scoped.startsWith('..') || scoped.startsWith('/'))
    throw new Error('Collector entry must remain inside the source root.')
  const file = await open(
    resolve(root, path),
    constants.O_RDONLY | constants.O_NOFOLLOW
  )
  try {
    const stat = await file.stat()
    if (!stat.isFile() || stat.size > maxBytes)
      throw new Error(
        `Collector entry must be a regular file under ${maxBytes === 1048576 ? '1 MB' : `${maxBytes} bytes`}.`
      )
    const data = Buffer.alloc(maxBytes + 1)
    const { bytesRead } = await file.read(data, 0, data.length, 0)
    if (bytesRead > maxBytes)
      throw new Error('Collector entry exceeds its read bound.')
    return data.subarray(0, bytesRead).toString('utf8')
  } finally {
    await file.close()
  }
}

function literal(node: ts.Expression): string | number | boolean | null {
  if (
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isParenthesizedExpression(node)
  )
    return literal(node.expression)
  if (ts.isStringLiteralLike(node)) return node.text
  if (ts.isNumericLiteral(node)) return Number(node.text)
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false
  return null
}

export function collectErrorRegistry(text: string, owner: string | null) {
  const source = ts.createSourceFile(
    'errors.ts',
    text,
    ts.ScriptTarget.Latest,
    true
  )
  const errors: ErrorCatalogSnapshot['errors'] = []
  const knownStatusImport = source.statements.some(
    (statement) =>
      ts.isImportDeclaration(statement) &&
      ts.isStringLiteral(statement.moduleSpecifier) &&
      /(?:^@876\/core(?:\/types\/errors)?$|(?:^|\/)types\/errors$)/.test(
        statement.moduleSpecifier.text
      ) &&
      statement.importClause?.namedBindings &&
      ts.isNamedImports(statement.importClause.namedBindings) &&
      statement.importClause.namedBindings.elements.some(
        (element) =>
          element.name.text === 'HttpStatus' &&
          (!element.propertyName || element.propertyName.text === 'HttpStatus')
      )
  )
  let staticRegistry = false
  let unresolvedRegistry = false
  function visit(node: ts.Node) {
    if (
      ts.isVariableDeclaration(node) &&
      /(?:ERRORS|ERROR_REGISTRY|errorRegistry)$/.test(
        node.name.getText(source)
      ) &&
      node.initializer
    ) {
      let value = node.initializer
      while (ts.isAsExpression(value) || ts.isSatisfiesExpression(value))
        value = value.expression
      if (ts.isObjectLiteralExpression(value)) {
        staticRegistry = true
        if (
          value.properties.some((property) => ts.isSpreadAssignment(property))
        )
          unresolvedRegistry = true
      }
    }
    if (
      ts.isPropertyAssignment(node) &&
      ts.isStringLiteralLike(node.name) &&
      /^[a-z][a-z0-9-]*\/[a-z0-9-]+$/.test(node.name.text) &&
      ts.isObjectLiteralExpression(node.initializer)
    ) {
      const fields = new Map(
        node.initializer.properties.flatMap((property) =>
          ts.isPropertyAssignment(property)
            ? [
                [
                  property.name.getText(source).replace(/^['"]|['"]$/g, ''),
                  knownStatusImport &&
                  ts.isPropertyAccessExpression(property.initializer) &&
                  property.initializer.expression.getText(source) ===
                    'HttpStatus'
                    ? (HttpStatus[
                        property.initializer.name
                          .text as keyof typeof HttpStatus
                      ] ?? null)
                    : literal(property.initializer),
                ] as const,
              ]
            : []
        )
      )
      const message = fields.get('message')
      const status = fields.get('httpStatus') ?? fields.get('status')
      const retryable = fields.get('retryable')
      const renamedTo = fields.get('renamedTo')
      const lifecycle = fields.get('state')
      errors.push({
        code: node.name.text,
        domain: node.name.text.split('/')[0]!,
        message: typeof message === 'string' ? message : null,
        status: typeof status === 'number' ? status : null,
        retryable: typeof retryable === 'boolean' ? retryable : null,
        owner,
        state:
          typeof renamedTo === 'string'
            ? 'renamed'
            : lifecycle === 'removed'
              ? 'removed'
              : lifecycle === 'deprecated' || fields.get('deprecated') === true
                ? 'deprecated'
                : 'active',
        ...(typeof renamedTo === 'string' ? { renamedTo } : {}),
      })
    } else ts.forEachChild(node, visit)
  }
  visit(source)
  if (unresolvedRegistry)
    throw new Error(
      'Composed registries require their bounded static fragments; unresolved entries cannot be treated as removals.'
    )
  if (!errors.length && !staticRegistry)
    throw new Error('No static namespaced error registry entries were found.')
  return errorCatalogSnapshotSchema.parse({
    errors: errors.sort((a, b) => a.code.localeCompare(b.code)),
  })
}

/**
 * Keys whose values are stack traces, database details or raw provider
 * responses (D11). Outside a schema's `properties` their values never leave
 * the machine; a schema that only names such a field is kept.
 */
const INTERNAL_DETAIL_KEY =
  /^(?:stack|stackTrace|stack_trace|sql|sqlMessage|sqlState|dbError|databaseError|rawResponse|raw_response|providerResponse|provider_response)$/

export function redactContract(
  value: unknown,
  context = '',
  sensitiveParent = false,
  depth = 0,
  inProperties = false
): unknown {
  if (depth > 64) throw new Error('Contract nesting exceeds collector bounds.')
  const sensitive =
    sensitiveParent ||
    /authorization|password|secret|credential|token|api[-_]?key/i.test(context)
  if (Array.isArray(value))
    return value.map((item) =>
      redactContract(item, context, sensitive, depth + 1)
    )
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => {
        if (
          sensitive &&
          ['example', 'examples', 'default', 'value'].includes(key)
        )
          return [key, '[redacted]']
        if (!inProperties && INTERNAL_DETAIL_KEY.test(key))
          return [key, '[redacted]']
        return [
          key,
          redactContract(
            item,
            key === 'properties' ? '' : key,
            sensitive,
            depth + 1,
            key === 'properties'
          ),
        ]
      })
    )
  if (typeof value === 'string') {
    if (
      /^(?:authorization|password|.*secret|.*token|api[-_]?key|credential)$/i.test(
        context
      )
    )
      return '[redacted]'
    if (/(?:876_sk_|sk_live_|ghp_|Bearer\s+)[a-zA-Z0-9_.-]{16,}/.test(value))
      return '[redacted]'
    if (
      /-----BEGIN [A-Z ]*PRIVATE KEY-----|\beyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+/.test(
        value
      )
    )
      return '[redacted]'
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) {
      try {
        const url = new URL(value)
        url.username = ''
        url.password = ''
        for (const key of [...url.searchParams.keys()])
          if (/token|secret|key|password|credential/i.test(key))
            url.searchParams.delete(key)
        return url.toString()
      } catch {
        return value
      }
    }
  }
  return value
}

export function collectOpenApi(text: string, yaml = false) {
  const parsed: unknown = yaml
    ? parseYaml(text, { maxAliasCount: 50 })
    : JSON.parse(text)
  const document = redactContract(parsed)
  if (
    !document ||
    typeof document !== 'object' ||
    Array.isArray(document) ||
    !('openapi' in document) ||
    typeof document.openapi !== 'string' ||
    !/^3\./.test(document.openapi)
  )
    throw new Error('Collector requires an authoritative OpenAPI 3 document.')
  const record = document as Record<string, unknown>
  const paths = record.paths
  if (!paths || typeof paths !== 'object' || Array.isArray(paths))
    throw new Error('OpenAPI paths are missing.')
  const info = record.info as { title?: string } | undefined
  const operations = Object.entries(paths).flatMap(([path, pathItem]) => {
    if (!pathItem || typeof pathItem !== 'object') return []
    return Object.entries(pathItem).flatMap(([method, value]) => {
      if (
        ![
          'get',
          'put',
          'post',
          'delete',
          'options',
          'head',
          'patch',
          'trace',
        ].includes(method) ||
        !value ||
        typeof value !== 'object'
      )
        return []
      const operation = value as Record<string, unknown>
      const pathParameters =
        'parameters' in pathItem && Array.isArray(pathItem.parameters)
          ? pathItem.parameters
          : []
      return [
        {
          operationId:
            typeof operation.operationId === 'string'
              ? operation.operationId
              : `${method.toUpperCase()} ${path}`,
          method: method.toUpperCase(),
          path,
          summary:
            typeof operation.summary === 'string' ? operation.summary : null,
          parameters: [
            ...pathParameters,
            ...(Array.isArray(operation.parameters)
              ? operation.parameters
              : []),
          ],
          requestBody: operation.requestBody,
          responses: operation.responses,
          security: operation.security ?? record.security,
        },
      ]
    })
  })
  operations.sort(
    (left, right) =>
      left.path.localeCompare(right.path) ||
      left.method.localeCompare(right.method)
  )
  return openApiSnapshotSchema.parse({
    title: info?.title ?? 'HTTP API',
    operations,
    document: record,
  })
}

export function collectStatistics(text: string) {
  return statisticsSnapshotSchema.parse(JSON.parse(text))
}

export function collectMcpTools(text: string): McpRegistrySnapshot {
  const raw: unknown = JSON.parse(text)
  const parsed = mcpRegistrySnapshotSchema.safeParse(raw)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    const path = issue?.path.length ? issue.path.map(String).join('.') : 'root'
    throw new Error(
      `Invalid MCP tool registry at ${path}: ${issue?.message ?? 'invalid snapshot'}`
    )
  }
  return {
    tools: [...parsed.data.tools].sort((a, b) => a.name.localeCompare(b.name)),
  }
}

function stripPrismaComment(line: string): string {
  let inQuotes = false
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]
    if (ch === '"' && line[i - 1] !== '\\') {
      inQuotes = !inQuotes
      continue
    }
    if (!inQuotes && ch === '/' && line[i + 1] === '/') {
      return line.slice(0, i).trim()
    }
  }
  return line.trim()
}

function countBraceDelta(line: string): number {
  let inQuotes = false
  let delta = 0
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]
    if (ch === '"' && line[i - 1] !== '\\') {
      inQuotes = !inQuotes
      continue
    }
    if (inQuotes) continue
    if (ch === '{') delta += 1
    else if (ch === '}') delta -= 1
  }
  return delta
}

function countParenDelta(line: string): number {
  let inQuotes = false
  let delta = 0
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]
    if (ch === '"' && line[i - 1] !== '\\') {
      inQuotes = !inQuotes
      continue
    }
    if (inQuotes) continue
    if (ch === '(') delta += 1
    else if (ch === ')') delta -= 1
  }
  return delta
}

function extractPrismaFieldAttributes(rest: string): string[] {
  const attrs: string[] = []
  let i = 0
  const n = rest.length
  while (i < n) {
    while (i < n && /\s/.test(rest[i]!)) i += 1
    if (i >= n) break
    if (rest[i] !== '@') {
      while (i < n && !/\s/.test(rest[i]!)) i += 1
      continue
    }
    const start = i
    let parenDepth = 0
    let inQuotes = false
    while (i < n) {
      const ch = rest[i]!
      if (ch === '"' && rest[i - 1] !== '\\') {
        inQuotes = !inQuotes
        i += 1
        continue
      }
      if (!inQuotes) {
        if (ch === '(') parenDepth += 1
        else if (ch === ')') parenDepth = Math.max(0, parenDepth - 1)
        else if (parenDepth === 0 && /\s/.test(ch)) break
      }
      i += 1
    }
    const token = rest.slice(start, i).trim()
    if (token) attrs.push(token)
  }
  return attrs
}

function parseIndexFieldsList(rawArgs: string): string[] {
  const bracketMatch = /\[([^\]]+)\]/.exec(rawArgs)
  const source = bracketMatch ? bracketMatch[1]! : rawArgs
  return source
    .split(',')
    .map((entry) => entry.trim().replace(/\(.*$/, '').trim())
    .filter((entry) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(entry))
}

export function collectSchema(text: string): SchemaSnapshot {
  const rawLines = text.split(/\r?\n/).map(stripPrismaComment)
  const modelNames = new Set<string>()
  for (const line of rawLines) {
    const match = /^model\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{/.exec(line)
    if (match?.[1]) {
      modelNames.add(match[1])
    }
  }

  const models: SchemaSnapshot['models'] = []
  let currentModel: SchemaSnapshot['models'][number] | null = null
  let skipBlockDepth = 0
  let modelBraceDepth = 0
  let pendingLine = ''
  let pendingParenDepth = 0

  for (const line of rawLines) {
    if (!line) continue

    if (skipBlockDepth > 0) {
      skipBlockDepth += countBraceDelta(line)
      if (skipBlockDepth < 0) skipBlockDepth = 0
      continue
    }

    if (!currentModel) {
      const modelStart = /^model\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{(.*)$/.exec(
        line
      )
      if (modelStart?.[1]) {
        currentModel = {
          name: modelStart[1],
          table: null,
          fields: [],
          relations: [],
          indexes: [],
        }
        modelBraceDepth = countBraceDelta(line)
        if (modelBraceDepth <= 0) {
          models.push(currentModel)
          currentModel = null
        }
        continue
      }

      const otherBlock =
        /^(?:enum|datasource|generator|type|view)\s+[A-Za-z_][A-Za-z0-9_]*\s*\{/.exec(
          line
        )
      if (otherBlock) {
        const delta = countBraceDelta(line)
        if (delta > 0) skipBlockDepth = delta
      }
      continue
    }

    const braceDelta = countBraceDelta(line)
    if (modelBraceDepth + braceDelta <= 0 && line === '}') {
      models.push(currentModel)
      currentModel = null
      modelBraceDepth = 0
      pendingLine = ''
      pendingParenDepth = 0
      continue
    }
    modelBraceDepth += braceDelta

    if (pendingParenDepth > 0) {
      pendingLine = `${pendingLine} ${line}`
      pendingParenDepth += countParenDelta(line)
      if (pendingParenDepth > 0) continue
    } else {
      const parenDelta = countParenDelta(line)
      if (parenDelta > 0) {
        pendingLine = line
        pendingParenDepth = parenDelta
        continue
      }
      pendingLine = line
    }

    const statement = pendingLine.replace(/\}\s*$/, '').trim()
    pendingLine = ''
    pendingParenDepth = 0

    if (!statement) {
      if (modelBraceDepth <= 0) {
        models.push(currentModel)
        currentModel = null
      }
      continue
    }

    if (statement.startsWith('@@')) {
      const mapMatch = /^@@map\(\s*"([^"]+)"\s*\)/.exec(statement)
      if (mapMatch?.[1]) {
        currentModel.table = mapMatch[1]
      } else {
        const idxMatch = /^@@(index|unique|id)\s*\(([\s\S]*)\)\s*$/.exec(
          statement
        )
        if (idxMatch?.[1] && idxMatch[2] !== undefined) {
          const kind = idxMatch[1] as 'index' | 'unique' | 'id'
          const fields = parseIndexFieldsList(idxMatch[2])
          if (fields.length > 0 && currentModel.indexes.length < 200) {
            currentModel.indexes.push({ kind, fields })
          }
        }
      }
    } else {
      const fieldMatch =
        /^([A-Za-z_][A-Za-z0-9_]*)\s+([A-Za-z_][A-Za-z0-9_]*(?:\([^)]*\))?)(\?|\[\])?(?:\s+(.*))?$/.exec(
          statement
        )
      if (fieldMatch?.[1] && fieldMatch[2]) {
        const fieldName = fieldMatch[1]
        const fieldType = fieldMatch[2]
        const modifier = fieldMatch[3] ?? ''
        const nullable = modifier === '?'
        const list = modifier === '[]'
        const attributes = extractPrismaFieldAttributes(fieldMatch[4] ?? '')

        const relationAttr = attributes.find((attr) =>
          /^@relation(?:\b|\()/.test(attr)
        )
        const isRelation =
          modelNames.has(fieldType) || relationAttr !== undefined

        if (isRelation) {
          const onDeleteMatch = relationAttr
            ? /\bonDelete\s*:\s*([A-Za-z_][A-Za-z0-9_]*)/.exec(relationAttr)
            : null
          if (currentModel.relations.length < 200) {
            currentModel.relations.push({
              field: fieldName,
              target: fieldType,
              onDelete: onDeleteMatch?.[1] ?? null,
            })
          }
        } else {
          let defaultValue: string | null = null
          for (const attr of attributes) {
            if (attr.startsWith('@default(') && attr.endsWith(')')) {
              const rawDefault = attr.slice('@default('.length, -1).trim()
              defaultValue = rawDefault.replace(/^"(.*)"$/, '$1')
            } else if (attr === '@id' || attr.startsWith('@id(')) {
              if (currentModel.indexes.length < 200) {
                currentModel.indexes.push({ kind: 'id', fields: [fieldName] })
              }
            } else if (attr === '@unique' || attr.startsWith('@unique(')) {
              if (currentModel.indexes.length < 200) {
                currentModel.indexes.push({
                  kind: 'unique',
                  fields: [fieldName],
                })
              }
            }
          }

          if (currentModel.fields.length < 300) {
            currentModel.fields.push({
              name: fieldName,
              type: fieldType,
              nullable,
              list,
              default: defaultValue,
              attributes: attributes.slice(0, 50),
            })
          }
        }
      }
    }

    if (modelBraceDepth <= 0) {
      models.push(currentModel)
      currentModel = null
    }
  }

  return schemaSnapshotSchema.parse({
    dialect: 'prisma',
    models: models.slice(0, 500),
  })
}

export const DEFAULT_DOCS_COLLECTORS: readonly DocsCollector[] = [
  { key: 'statistics', version: '1', collect: collectStatistics },
  {
    key: 'schema',
    version: '1',
    collect: (text) => collectSchema(text),
  },
  {
    key: 'mcp-tools',
    version: '1',
    collect: (text) => collectMcpTools(text),
  },
  {
    key: '876-error-registry',
    version: '2',
    collect: (text, context) => collectErrorRegistry(text, context.owner),
  },
  {
    key: 'openapi',
    version: '1',
    collect: (text, context) =>
      collectOpenApi(text, /\.ya?ml$/i.test(context.path)),
  },
]

export async function collectDocsSnapshot(
  input: {
    key: DocsCollectorSnapshot['collectorKey']
    directory: string
    path: string
    sourceId: string
    revision: string | null
    owner?: string
    removed?: boolean
    sourceEvidence?: import('@876/projects/contracts').DocsSourceEvidence
  },
  collectors: readonly DocsCollector[] = DEFAULT_DOCS_COLLECTORS
): Promise<DocsCollectorSnapshot> {
  const started = performance.now()
  if (input.key === 'typedoc') return sdkReferenceCollection(input, started)
  let text: string | null
  try {
    text = await readCollectorEntry(
      input.directory,
      input.path,
      input.key === 'openapi' || input.key === 'mcp-tools' ? 8388608 : 1048576
    )
  } catch (error) {
    if (
      !input.removed ||
      input.key !== '876-error-registry' ||
      !error ||
      typeof error !== 'object' ||
      !('code' in error) ||
      error.code !== 'ENOENT'
    )
      throw error
    text = null
  }
  const matches = collectors.filter((collector) => collector.key === input.key)
  if (matches.length !== 1)
    throw new Error(
      'A collector must have exactly one registered implementation.'
    )
  const collector = matches[0]!
  const payload = redactContract(
    text === null
      ? { errors: [] }
      : collector.collect(text, {
          path: input.path,
          owner: input.owner ?? null,
        })
  )
  const snapshot = docsCollectorSnapshotSchema.parse({
    collectorKey: input.key,
    collectorVersion: collector.version,
    sourceId: input.sourceId,
    sourcePath: input.path,
    observedRevision: input.revision,
    trust: 'client-observed',
    collectedAt: Math.floor(Date.now() / 1000),
    collectorLatencyMs: performance.now() - started,
    fingerprint: fingerprintJsonContract('collector-snapshot', payload)
      .fingerprint,
    sourceEvidence: input.sourceEvidence,
    payload,
  })
  if (Buffer.byteLength(JSON.stringify(snapshot)) > MAX_DOCS_SNAPSHOT_BYTES)
    throw new Error(
      'Normalized collector snapshot exceeds 3 MB; collect a bounded API contract instead.'
    )
  return snapshot
}

/**
 * The SDK reference snapshot, read from the package source with the
 * TypeScript compiler API (D06). `path` is the package directory or its
 * package.json. The collector key stays `typedoc` because stored generated
 * pages name that generator.
 */
async function sdkReferenceCollection(
  input: Parameters<typeof collectDocsSnapshot>[0],
  started: number
): Promise<DocsCollectorSnapshot> {
  normalizeRepositoryPath(input.path)
  const container =
    input.path === 'package.json'
      ? '.'
      : input.path.replace(/\/package\.json$/, '').replace(/\/$/, '')
  const root = await realpath(input.directory)
  const discovery = await discoverTypescriptSdk({
    root,
    container,
    override: 'sdk',
  })
  if (!discovery)
    throw new Error(
      `${input.path}: the SDK collector needs a package directory with a package.json.`
    )
  if (discovery.resources.length === 0)
    throw new Error(
      `${discovery.packageName}: no client resource with methods was found from its entry points.`
    )
  const payload = redactContract(sdkReferenceSnapshot(discovery))
  const snapshot = docsCollectorSnapshotSchema.parse({
    collectorKey: 'typedoc',
    collectorVersion: '2',
    sourceId: input.sourceId,
    sourcePath: input.path,
    observedRevision: input.revision,
    trust: 'client-observed',
    collectedAt: Math.floor(Date.now() / 1000),
    collectorLatencyMs: Math.min(performance.now() - started, 60000),
    fingerprint: fingerprintJsonContract('collector-snapshot', payload)
      .fingerprint,
    sourceEvidence: input.sourceEvidence,
    payload,
  })
  if (Buffer.byteLength(JSON.stringify(snapshot)) > MAX_DOCS_SNAPSHOT_BYTES)
    throw new Error(
      'Normalized collector snapshot exceeds 3 MB; collect a bounded API contract instead.'
    )
  return snapshot
}

const CATALOG_IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  '.next',
  '.turbo',
  'dist',
  'build',
  'coverage',
  '__fixtures__',
  '__mocks__',
  'generated',
])
const CATALOG_MAX_FILES = 2000
const CATALOG_MAX_BYTES = 262_144

function isCatalogCollectableFile(relPath: string): boolean {
  if (relPath === 'pnpm-workspace.yaml' || relPath === 'package.json') {
    return true
  }
  if (relPath.endsWith('/package.json')) return true
  if (relPath.endsWith('.prisma')) return true
  if (/(?:^|\/)modules\.ts$/.test(relPath)) return true
  if (
    /(?:^|\/)(?:src\/)?app\/(?:.+\/)?(?:page\.(?:tsx|ts|jsx|js)|route\.(?:ts|js))$/.test(
      relPath
    )
  ) {
    return true
  }
  if (
    /(?:^|\/)(?:__tests__|tests?)\/|(?:\.(?:test|spec)|\.d)\.(?:ts|tsx|js|jsx|mjs|cjs)$/.test(
      relPath
    )
  ) {
    return false
  }
  return /\.(?:ts|tsx|js|jsx|mjs|cjs)$/.test(relPath)
}

/**
 * Deterministic directory-based software catalog collector (Item 0, D16).
 * Walks the bounded repository root safely without following symlinks and
 * delegates to `collectSoftwareCatalog`. Zero model calls.
 */
export async function collectSoftwareCatalogDirectory(input: {
  directory: string
  commit?: string | null
  repositoryId?: string | null
  complete?: boolean
  application?: { key?: string; name?: string; path?: string }
}): Promise<CollectSoftwareCatalogOutput> {
  const root = await realpath(input.directory)
  const files = new Map<string, string>()

  async function walk(currentDir: string, prefix: string, depth: number) {
    if (depth > 10 || files.size >= CATALOG_MAX_FILES) return
    const entries = await readdir(currentDir, { withFileTypes: true })
    entries.sort((a, b) => a.name.localeCompare(b.name))
    for (const entry of entries) {
      if (files.size >= CATALOG_MAX_FILES) break
      if (entry.isSymbolicLink()) continue
      if (entry.isDirectory()) {
        if (CATALOG_IGNORED_DIRS.has(entry.name)) continue
        const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name
        await walk(resolve(currentDir, entry.name), nextPrefix, depth + 1)
      } else if (entry.isFile()) {
        const relPath = prefix ? `${prefix}/${entry.name}` : entry.name
        if (!isCatalogCollectableFile(relPath)) continue
        try {
          const text = await readCollectorEntry(
            root,
            relPath,
            CATALOG_MAX_BYTES
          )
          files.set(relPath, text)
        } catch {
          // Skip files exceeding collector bounds or forbidden patterns (.env).
        }
      }
    }
  }

  await walk(root, '', 0)
  return collectSoftwareCatalog({
    files,
    commit: input.commit ?? null,
    repositoryId: input.repositoryId ?? null,
    complete: input.complete ?? true,
    application: input.application,
  })
}
