import { constants } from 'node:fs'
import { open, realpath } from 'node:fs/promises'
import { resolve, relative, basename } from 'node:path'
import ts from 'typescript'
import { parse as parseYaml } from 'yaml'
import { HttpStatus } from '@876/projects/shared/core/types/errors'
import {
  docsCollectorSnapshotSchema,
  errorCatalogSnapshotSchema,
  openApiSnapshotSchema,
  statisticsSnapshotSchema,
  normalizeRepositoryPath,
  MAX_DOCS_SNAPSHOT_BYTES,
  type DocsCollectorSnapshot,
  type DocsCollector,
  type ErrorCatalogSnapshot,
} from '@876/projects/contracts'
import { fingerprintJsonContract } from '@876/projects/fingerprints'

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

export function redactContract(
  value: unknown,
  context = '',
  sensitiveParent = false,
  depth = 0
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
        return [
          key,
          redactContract(
            item,
            key === 'properties' ? '' : key,
            sensitive,
            depth + 1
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

export const DEFAULT_DOCS_COLLECTORS: readonly DocsCollector[] = [
  { key: 'statistics', version: '1', collect: collectStatistics },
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
  let text: string | null
  try {
    text = await readCollectorEntry(
      input.directory,
      input.path,
      input.key === 'openapi' ? 8388608 : 1048576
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
