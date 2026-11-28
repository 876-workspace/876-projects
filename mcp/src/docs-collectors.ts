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
  typedocSnapshotSchema,
  normalizeRepositoryPath,
  MAX_DOCS_SNAPSHOT_BYTES,
  type CollectSoftwareCatalogOutput,
  type DocsCollectorSnapshot,
  type DocsCollector,
  type ErrorCatalogSnapshot,
  type McpRegistrySnapshot,
  type SchemaSnapshot,
  type TypedocSnapshot,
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

interface TypeDocCommentPart {
  kind?: string
  text?: string
}

interface TypeDocCommentTag {
  tag?: string
  content?: TypeDocCommentPart[]
}

interface TypeDocComment {
  summary?: TypeDocCommentPart[]
  blockTags?: TypeDocCommentTag[]
}

interface TypeDocType {
  type?: string
  name?: string
  value?: unknown
  target?: number | unknown
  typeArguments?: TypeDocType[]
  elementType?: TypeDocType
  elements?: TypeDocType[]
  types?: TypeDocType[]
  operator?: string
  queryType?: TypeDocType
  declaration?: TypeDocNode
}

interface TypeDocNode {
  id?: number
  name?: string
  kind?: number
  flags?: {
    isPrivate?: boolean
    isProtected?: boolean
    isOptional?: boolean
    isRest?: boolean
    isExternal?: boolean
  }
  comment?: TypeDocComment
  children?: TypeDocNode[]
  signatures?: TypeDocNode[]
  parameters?: TypeDocNode[]
  type?: TypeDocType
  defaultValue?: string
  sources?: Array<{ fileName?: string; url?: string }>
}

const TYPEDOC_EXPECTED_MAJOR = '2'
const MAX_TYPEDOC_TYPE_LENGTH = 2000
const MAX_TYPEDOC_SIGNATURE_LENGTH = 4000
const MAX_TYPEDOC_DESCRIPTION_LENGTH = 10000

function boundText(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text
  return `${text.slice(0, maxLength - 3).trimEnd()}...`
}

function declaredTypeName(node: TypeDocType | undefined): string | null {
  if (!node || typeof node !== 'object') return null
  if (
    typeof node.name === 'string' &&
    node.name.trim() &&
    !node.name.startsWith('__')
  ) {
    return node.name.trim()
  }
  const declName = node.declaration?.name
  if (
    typeof declName === 'string' &&
    declName.trim() &&
    !declName.startsWith('__')
  ) {
    return declName.trim()
  }
  if (
    node.target &&
    typeof node.target === 'object' &&
    'qualifiedName' in node.target &&
    typeof (node.target as { qualifiedName?: unknown }).qualifiedName ===
      'string'
  ) {
    const qualified = (
      node.target as { qualifiedName: string }
    ).qualifiedName.trim()
    if (qualified && !qualified.startsWith('__')) return qualified
  }
  return null
}

function commentText(parts?: TypeDocCommentPart[]): string {
  if (!Array.isArray(parts)) return ''
  return parts
    .map((part) => (typeof part?.text === 'string' ? part.text : ''))
    .join('')
    .trim()
}

function commentTagText(
  comment: TypeDocComment | undefined,
  tags: string[]
): string {
  const block = comment?.blockTags?.find(
    (item) => typeof item?.tag === 'string' && tags.includes(item.tag)
  )
  return commentText(block?.content)
}

function isNullNode(node: TypeDocType | undefined): boolean {
  if (!node) return false
  return (
    (node.type === 'literal' && node.value === null) ||
    (node.type === 'intrinsic' && node.name === 'null')
  )
}

function isUndefinedNode(node: TypeDocType | undefined): boolean {
  if (!node) return false
  return (
    (node.type === 'intrinsic' && node.name === 'undefined') ||
    (node.type === 'literal' && node.value === undefined && 'value' in node)
  )
}

function formatTypeDocType(
  node: TypeDocType | undefined,
  stripNullish = false,
  depth = 0
): string {
  if (!node || typeof node !== 'object') return 'unknown'
  if (depth > 12) return declaredTypeName(node) ?? 'object'
  switch (node.type) {
    case 'intrinsic':
      return typeof node.name === 'string' && node.name ? node.name : 'unknown'
    case 'literal':
      if (node.value === null) return 'null'
      if (typeof node.value === 'string') return JSON.stringify(node.value)
      if (typeof node.value === 'number' || typeof node.value === 'boolean')
        return String(node.value)
      return 'unknown'
    case 'reference': {
      const base = declaredTypeName(node) ?? 'unknown'
      if (Array.isArray(node.typeArguments) && node.typeArguments.length > 0) {
        return `${base}<${node.typeArguments.map((arg) => formatTypeDocType(arg, false, depth + 1)).join(', ')}>`
      }
      return base
    }
    case 'array': {
      const inner = formatTypeDocType(node.elementType, false, depth + 1)
      return node.elementType?.type === 'union' ||
        node.elementType?.type === 'intersection'
        ? `(${inner})[]`
        : `${inner}[]`
    }
    case 'union': {
      const items = (node.types ?? []).filter(
        (member) =>
          !stripNullish || (!isNullNode(member) && !isUndefinedNode(member))
      )
      if (items.length === 0) return 'null'
      return items
        .map((member) => formatTypeDocType(member, false, depth + 1))
        .join(' | ')
    }
    case 'intersection':
      return (
        (node.types ?? [])
          .map((member) => formatTypeDocType(member, false, depth + 1))
          .join(' & ') || 'unknown'
      )
    case 'tuple':
      return `[${(node.elements ?? []).map((member) => formatTypeDocType(member, false, depth + 1)).join(', ')}]`
    case 'typeOperator':
      return `${node.operator ?? 'readonly'} ${formatTypeDocType(node.target as TypeDocType | undefined, false, depth + 1)}`.trim()
    case 'query':
      return `typeof ${formatTypeDocType(node.queryType, false, depth + 1)}`
    case 'reflection': {
      const declared = declaredTypeName(node)
      if (declared) return declared
      const sig = node.declaration?.signatures?.[0]
      if (sig) {
        const params = (sig.parameters ?? [])
          .map(
            (param) =>
              `${param.name ?? 'arg'}${param.flags?.isOptional ? '?' : ''}: ${formatTypeDocType(param.type, false, depth + 1)}`
          )
          .join(', ')
        return `(${params}) => ${formatTypeDocType(sig.type, false, depth + 1)}`
      }
      const children = node.declaration?.children ?? []
      if (children.length > 0) {
        const fields = children
          .map(
            (child) =>
              `${child.name ?? 'field'}${child.flags?.isOptional ? '?' : ''}: ${formatTypeDocType(child.type, false, depth + 1)}`
          )
          .join('; ')
        return `{ ${fields} }`
      }
      return 'object'
    }
    default:
      return declaredTypeName(node) ?? 'unknown'
  }
}

function formatBoundedTypeDocType(
  node: TypeDocType | undefined,
  stripNullish = false,
  maxLength = MAX_TYPEDOC_TYPE_LENGTH
): string {
  const formatted = formatTypeDocType(node, stripNullish)
  if (formatted.length <= maxLength) return formatted
  if (
    node?.type !== 'reference' ||
    !Array.isArray(node.typeArguments) ||
    node.typeArguments.length === 0
  ) {
    const declared = declaredTypeName(node)
    if (declared && declared.length <= maxLength) return declared
  }
  return boundText(formatted, maxLength)
}

function isPublicNode(node: TypeDocNode): boolean {
  if (!node.name || node.name.startsWith('#') || node.name.startsWith('_'))
    return false
  if (node.flags?.isPrivate || node.flags?.isProtected) return false
  return true
}

function getMethodSignatureNode(node: TypeDocNode): TypeDocNode | null {
  if (!isPublicNode(node)) return null
  // Method (2048) or Function (64)
  if (
    (node.kind === 2048 || node.kind === 64) &&
    Array.isArray(node.signatures) &&
    node.signatures[0]
  ) {
    return node.signatures[0]
  }
  // Property (1024) or Variable (32) with reflection signature
  if (
    (node.kind === 1024 || node.kind === 32) &&
    node.type?.type === 'reflection' &&
    Array.isArray(node.type.declaration?.signatures) &&
    node.type.declaration.signatures[0]
  ) {
    return node.type.declaration.signatures[0]
  }
  return null
}

function normalizeResourceName(rawName: string): string {
  const withoutFactory = rawName.replace(/^create([A-Z]\w*)Resources?$/, '$1')
  const withoutSuffix =
    withoutFactory.replace(/Resources?$/, '') || withoutFactory
  return withoutSuffix.replace(/^[A-Z]+/, (match) =>
    match.length > 1 && match.length < withoutSuffix.length
      ? match.slice(0, -1).toLowerCase() + match.slice(-1)
      : match.toLowerCase()
  )
}

function unwrapReturnType(
  typeNode: TypeDocType | undefined
): TypeDocType | undefined {
  let current = typeNode
  let depth = 0
  while (
    current &&
    depth < 8 &&
    current.type === 'reference' &&
    (current.name === 'Promise' ||
      current.name === 'Result' ||
      current.name === 'Awaited') &&
    Array.isArray(current.typeArguments) &&
    current.typeArguments[0]
  ) {
    current = current.typeArguments[0]
    depth += 1
  }
  return current
}

function resolveTypeProperties(
  typeNode: TypeDocType | undefined,
  byId: Map<number, TypeDocNode>,
  byName: Map<string, TypeDocNode>,
  visited = new Set<number | string>()
): TypeDocNode[] {
  if (!typeNode) return []
  if (typeNode.type === 'reflection' && typeNode.declaration) {
    return (typeNode.declaration.children ?? []).filter(
      (child) =>
        isPublicNode(child) &&
        !getMethodSignatureNode(child) &&
        child.kind !== 512
    )
  }
  if (typeNode.type === 'reference') {
    const key =
      typeof typeNode.target === 'number'
        ? typeNode.target
        : typeof typeNode.name === 'string'
          ? typeNode.name
          : null
    if (key === null || visited.has(key)) return []
    visited.add(key)
    const decl =
      typeof typeNode.target === 'number'
        ? byId.get(typeNode.target)
        : typeof typeNode.name === 'string'
          ? byName.get(typeNode.name)
          : undefined
    if (!decl) return []
    if (Array.isArray(decl.children) && decl.children.length > 0) {
      return decl.children.filter(
        (child) =>
          isPublicNode(child) &&
          !getMethodSignatureNode(child) &&
          child.kind !== 512
      )
    }
    if (decl.type) {
      return resolveTypeProperties(decl.type, byId, byName, visited)
    }
  }
  if (typeNode.type === 'intersection' && Array.isArray(typeNode.types)) {
    const seen = new Set<string>()
    const merged: TypeDocNode[] = []
    for (const part of typeNode.types) {
      for (const prop of resolveTypeProperties(part, byId, byName, visited)) {
        if (prop.name && !seen.has(prop.name)) {
          seen.add(prop.name)
          merged.push(prop)
        }
      }
    }
    return merged
  }
  if (typeNode.type === 'union' && Array.isArray(typeNode.types)) {
    const nonNull = typeNode.types.filter(
      (member) => !isNullNode(member) && !isUndefinedNode(member)
    )
    if (nonNull.length === 1) {
      return resolveTypeProperties(nonNull[0], byId, byName, visited)
    }
  }
  return []
}

function toTypedocAttribute(
  prop: TypeDocNode
): TypedocSnapshot['resources'][number]['object'][number] {
  const nullable =
    isNullNode(prop.type) ||
    (prop.type?.type === 'union' &&
      Array.isArray(prop.type.types) &&
      prop.type.types.some((member) => isNullNode(member)))
  const optionalInUnion =
    prop.type?.type === 'union' &&
    Array.isArray(prop.type.types) &&
    prop.type.types.some((member) => isUndefinedNode(member))
  return {
    name: prop.name ?? 'field',
    type: formatBoundedTypeDocType(prop.type, true),
    required: !prop.flags?.isOptional && !optionalInUnion,
    nullable: Boolean(nullable),
    description: boundText(
      commentText(prop.comment?.summary),
      MAX_TYPEDOC_DESCRIPTION_LENGTH
    ),
  }
}

function extractFlattenedParameters(
  params: TypeDocNode[],
  byId: Map<number, TypeDocNode>,
  byName: Map<string, TypeDocNode>
): TypedocSnapshot['resources'][number]['methods'][number]['parameters'] {
  const result: TypedocSnapshot['resources'][number]['methods'][number]['parameters'] =
    []
  function visitParam(
    node: TypeDocNode,
    prefix: string,
    depth: number,
    visitedTypes: Set<number | string>
  ) {
    if (result.length >= 100 || !node.name) return
    const fullName = prefix ? `${prefix}.${node.name}` : node.name
    const optionalInUnion =
      node.type?.type === 'union' &&
      Array.isArray(node.type.types) &&
      node.type.types.some((member) => isUndefinedNode(member))
    const rawDefault =
      typeof node.defaultValue === 'string' &&
      node.defaultValue.trim() &&
      node.defaultValue.trim() !== '...'
        ? node.defaultValue.trim()
        : commentTagText(node.comment, ['@default', '@defaultValue']) || null
    result.push({
      name: fullName,
      type: formatBoundedTypeDocType(
        node.type,
        Boolean(node.flags?.isOptional)
      ),
      required:
        !node.flags?.isOptional && !optionalInUnion && rawDefault === null,
      default:
        rawDefault !== null
          ? boundText(rawDefault, MAX_TYPEDOC_TYPE_LENGTH)
          : null,
      description: boundText(
        commentText(node.comment?.summary),
        MAX_TYPEDOC_DESCRIPTION_LENGTH
      ),
    })
    if (depth >= 4 || result.length >= 100) return
    const nextVisited = new Set(visitedTypes)
    const nestedProps = resolveTypeProperties(
      node.type,
      byId,
      byName,
      nextVisited
    )
    for (const child of nestedProps) {
      if (result.length >= 100) break
      visitParam(child, fullName, depth + 1, nextVisited)
    }
  }
  for (const param of params) {
    if (result.length >= 100) break
    visitParam(param, '', 0, new Set())
  }
  return result
}

function resolveTypeDocSourcePath(
  sourceRef: { fileName?: string; url?: string } | undefined,
  fileEntries: readonly string[],
  fallbackPath: string
): string {
  const rawFile =
    typeof sourceRef?.fileName === 'string' && sourceRef.fileName.trim()
      ? sourceRef.fileName.trim().replace(/\\/g, '/')
      : null
  if (rawFile) {
    for (const entry of fileEntries) {
      if (rawFile === entry || rawFile.endsWith(`/${entry}`)) {
        return entry
      }
    }
    if (typeof sourceRef?.url === 'string') {
      const match = /\/(?:blob|tree)\/[^/]+\/([^#?]+)/.exec(sourceRef.url)
      const urlPath = match?.[1]?.trim()
      if (urlPath && (rawFile === urlPath || rawFile.endsWith(`/${urlPath}`))) {
        return urlPath
      }
    }
    return rawFile
  }
  return fallbackPath
}

export function collectTypedoc(
  text: string,
  context: { path: string; owner: string | null } = {
    path: 'typedoc.json',
    owner: null,
  }
): TypedocSnapshot {
  const parsed: unknown = JSON.parse(text)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Collector requires a TypeDoc JSON object.')
  }
  const raw = parsed as Record<string, unknown>
  const rawVersion =
    typeof raw.schemaVersion === 'string'
      ? raw.schemaVersion.trim()
      : typeof raw.typedocVersion === 'string'
        ? raw.typedocVersion.trim()
        : typeof raw.version === 'string'
          ? raw.version.trim()
          : ''
  const major = rawVersion.split('.')[0] ?? ''
  if (!rawVersion || major !== TYPEDOC_EXPECTED_MAJOR) {
    throw new Error(
      `Unsupported TypeDoc version ${rawVersion || 'unknown'}; expected ${TYPEDOC_EXPECTED_MAJOR}.x`
    )
  }

  const packageName =
    typeof raw.packageName === 'string' && raw.packageName.trim()
      ? raw.packageName.trim()
      : typeof raw.name === 'string' && raw.name.trim()
        ? raw.name.trim()
        : 'package'
  const packageVersion =
    typeof raw.packageVersion === 'string' && raw.packageVersion.trim()
      ? raw.packageVersion.trim()
      : null

  const rawFilesEntries =
    raw.files &&
    typeof raw.files === 'object' &&
    'entries' in raw.files &&
    raw.files.entries &&
    typeof raw.files.entries === 'object'
      ? Object.values(raw.files.entries as Record<string, unknown>)
          .filter(
            (entry): entry is string =>
              typeof entry === 'string' && Boolean(entry.trim())
          )
          .map((entry) => entry.trim().replace(/\\/g, '/'))
          .sort((a, b) => b.length - a.length)
      : []

  const root = raw as unknown as TypeDocNode
  const byId = new Map<number, TypeDocNode>()
  const byName = new Map<string, TypeDocNode>()

  function indexTree(node: TypeDocNode) {
    if (typeof node.id === 'number') byId.set(node.id, node)
    if (
      typeof node.name === 'string' &&
      node.name &&
      (node.kind === 128 || node.kind === 256 || node.kind === 2097152) &&
      !byName.has(node.name)
    ) {
      byName.set(node.name, node)
    }
    for (const child of node.children ?? []) indexTree(child)
    for (const sig of node.signatures ?? []) indexTree(sig)
    for (const param of node.parameters ?? []) indexTree(param)
    if (node.type?.declaration) indexTree(node.type.declaration)
  }
  indexTree(root)

  const declarations: Array<{ node: TypeDocNode; moduleName: string | null }> =
    []
  function collectExportedDeclarations(
    node: TypeDocNode,
    moduleName: string | null
  ) {
    for (const child of node.children ?? []) {
      if (
        child.flags?.isPrivate ||
        child.flags?.isProtected ||
        child.flags?.isExternal
      )
        continue
      // Module (2)
      if (child.kind === 2) {
        collectExportedDeclarations(child, child.name ?? moduleName)
      } else {
        declarations.push({ node: child, moduleName })
      }
    }
  }
  collectExportedDeclarations(root, null)

  const resourcesByName = new Map<
    string,
    TypedocSnapshot['resources'][number]
  >()
  for (const { node, moduleName } of declarations) {
    if (resourcesByName.size >= 200) break
    if (!isPublicNode(node)) continue

    let memberNodes: TypeDocNode[] = []
    let fallbackPropertyNodes: TypeDocNode[] = []

    if (node.kind === 128 || node.kind === 256) {
      // Class or Interface
      const publicChildren = (node.children ?? []).filter(
        (child) => isPublicNode(child) && child.kind !== 512
      )
      const methodChildren = publicChildren.filter((child) =>
        Boolean(getMethodSignatureNode(child))
      )
      if (methodChildren.length === 0) continue
      memberNodes = methodChildren
      fallbackPropertyNodes = publicChildren.filter(
        (child) => !getMethodSignatureNode(child) && child.kind === 1024
      )
    } else if (node.kind === 32 || node.kind === 4) {
      // Exported variable/object of functions or namespace of functions
      const candidateChildren =
        node.type?.type === 'reflection' && node.type.declaration?.children
          ? node.type.declaration.children
          : (node.children ?? [])
      const publicChildren = candidateChildren.filter(
        (child) => isPublicNode(child) && child.kind !== 512
      )
      const methodChildren = publicChildren.filter((child) =>
        Boolean(getMethodSignatureNode(child))
      )
      if (
        methodChildren.length === 0 ||
        methodChildren.length !== publicChildren.length
      )
        continue
      memberNodes = methodChildren
    } else if (
      node.kind === 64 &&
      /^create[A-Z]\w*Resources?$/.test(node.name ?? '')
    ) {
      // Resource factory returning an object of methods
      const returnType = node.signatures?.[0]?.type
      const candidateChildren =
        returnType?.type === 'reflection' && returnType.declaration?.children
          ? returnType.declaration.children
          : []
      const publicChildren = candidateChildren.filter(
        (child) => isPublicNode(child) && child.kind !== 512
      )
      const methodChildren = publicChildren.filter((child) =>
        Boolean(getMethodSignatureNode(child))
      )
      if (methodChildren.length === 0) continue
      memberNodes = methodChildren
    } else {
      continue
    }

    const resourceName = normalizeResourceName(node.name!)
    const importPath =
      moduleName && moduleName.startsWith(`${packageName}/`)
        ? moduleName
        : packageName

    const returnTypeCounts = new Map<
      string,
      { count: number; props: TypeDocNode[] }
    >()
    const methods: TypedocSnapshot['resources'][number]['methods'] = []

    for (const member of memberNodes.slice(0, 100)) {
      const sig = getMethodSignatureNode(member)
      if (!sig || !member.name) continue
      const params = sig.parameters ?? []
      const paramsSig = params
        .map(
          (param) =>
            `${param.flags?.isRest ? '...' : ''}${param.name ?? 'arg'}${param.flags?.isOptional ? '?' : ''}: ${formatBoundedTypeDocType(param.type)}`
        )
        .join(', ')
      const returnTypeStr = formatBoundedTypeDocType(sig.type)
      const signature = boundText(
        `${resourceName}.${member.name}(${paramsSig}): ${returnTypeStr}`,
        MAX_TYPEDOC_SIGNATURE_LENGTH
      )
      const returnDescription = boundText(
        commentTagText(sig.comment, ['@returns', '@return']) ||
          commentTagText(member.comment, ['@returns', '@return']) ||
          '',
        MAX_TYPEDOC_DESCRIPTION_LENGTH
      )
      const sourceRef =
        member.sources?.[0] ?? sig.sources?.[0] ?? node.sources?.[0]
      const rawSource = resolveTypeDocSourcePath(
        sourceRef,
        rawFilesEntries,
        context.path
      )
      const source = normalizeRepositoryPath(rawSource)

      methods.push({
        name: `${resourceName}.${member.name}`,
        signature,
        parameters: extractFlattenedParameters(params, byId, byName),
        returns: {
          type: returnTypeStr,
          description: returnDescription,
        },
        source,
      })

      const unwrapped = unwrapReturnType(sig.type)
      const props = resolveTypeProperties(unwrapped, byId, byName)
      if (props.length > 0 && unwrapped) {
        const typeKey =
          unwrapped.type === 'reference' && typeof unwrapped.target === 'number'
            ? `id:${unwrapped.target}`
            : formatTypeDocType(unwrapped, true)
        const existing = returnTypeCounts.get(typeKey)
        if (existing) {
          existing.count += 1
        } else {
          returnTypeCounts.set(typeKey, { count: 1, props })
        }
      }
    }

    if (methods.length === 0) continue

    let bestProps: TypeDocNode[] = fallbackPropertyNodes
    let bestCount = 0
    for (const entry of returnTypeCounts.values()) {
      if (entry.count > bestCount) {
        bestCount = entry.count
        bestProps = entry.props
      }
    }

    const objectAttributes = bestProps
      .slice(0, 200)
      .map((prop) => toTypedocAttribute(prop))

    resourcesByName.set(resourceName, {
      name: resourceName,
      importPath,
      object: objectAttributes,
      methods,
    })
  }

  return typedocSnapshotSchema.parse({
    package: {
      name: packageName,
      version: packageVersion,
    },
    resources: [...resourcesByName.values()],
  })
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
    key: 'typedoc',
    version: '1',
    collect: (text, context) => collectTypedoc(text, context),
  },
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
  let text: string | null
  try {
    text = await readCollectorEntry(
      input.directory,
      input.path,
      input.key === 'openapi' ||
        input.key === 'typedoc' ||
        input.key === 'mcp-tools'
        ? 8388608
        : 1048576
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
