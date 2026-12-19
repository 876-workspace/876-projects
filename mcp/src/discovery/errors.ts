import { dirname, posix } from 'node:path'
import ts from 'typescript'
import { parse as parseYaml } from 'yaml'
import {
  errorCategory,
  errorRetryable,
  type DocsContractEntity,
  type DocsDiscoveryResult,
} from '@876/projects/contracts'
import { collectErrorRegistry, redactContract } from '../docs-collectors.js'
import { bound, contractEntity, readSource } from './shared.js'

export const ERRORS_ADAPTER = 'errors'
const NAMESPACED = /^[a-z][a-z0-9-]*\/[a-z0-9-]+$/
const REGISTRY_HINT = /(?:ERRORS|ERROR_REGISTRY|errorRegistry)\b/
const ERROR_METHOD = /^(?:getError|projectsError|createError|apiError)$/
const MAX_DEPTH = 3
const MAX_VISITS = 200
/** Fields that must never reach a public error reference. */
const UNSAFE_DETAIL =
  /^(?:stack|stackTrace|trace|cause|sql|query|database|db[A-Z_]|raw|rawResponse|providerResponse|internal)/

export type DiscoveredError = {
  code: string
  status: number | null
  message: string | null
  retryable: boolean | null
  state: 'active' | 'deprecated' | 'renamed' | 'removed'
  renamedTo?: string
  source: 'registry' | 'class' | 'openapi'
  path: string
  line: number | null
  symbol: string
}

function lineOf(text: string, needle: string): number | null {
  const index = text.indexOf(needle)
  return index < 0 ? null : text.slice(0, index).split('\n').length
}

/** Static 876 error registries: objects of namespaced codes with a status. */
export async function registryErrors(
  root: string,
  files: readonly string[],
  warnings: string[]
): Promise<DiscoveredError[]> {
  const out: DiscoveredError[] = []
  for (const path of files) {
    const text = await readSource(root, path)
    if (!text || !REGISTRY_HINT.test(text)) continue
    if (!/['"][a-z][a-z0-9-]*\/[a-z0-9-]+['"]\s*:/.test(text)) continue
    try {
      for (const entry of collectErrorRegistry(text, null).errors)
        out.push({
          code: entry.code,
          status: entry.status,
          message: entry.message,
          retryable: entry.retryable,
          state: entry.state,
          ...(entry.renamedTo ? { renamedTo: entry.renamedTo } : {}),
          source: 'registry',
          path,
          line:
            lineOf(text, `'${entry.code}'`) ?? lineOf(text, `"${entry.code}"`),
          symbol: entry.code,
        })
    } catch (error) {
      warnings.push(
        `${path}: ${error instanceof Error ? error.message : 'unreadable error registry'}`
      )
    }
  }
  return out
}

function numberOf(node: ts.Expression | undefined): number | null {
  return node && ts.isNumericLiteral(node) ? Number(node.text) : null
}
function stringOf(node: ts.Expression | undefined): string | null {
  return node &&
    (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))
    ? node.text
    : null
}

/** Exported error classes with a literal `code`, such as `class NotFound { code = 'x' }`. */
export async function classErrors(
  root: string,
  files: readonly string[]
): Promise<DiscoveredError[]> {
  const out: DiscoveredError[] = []
  for (const path of files) {
    const text = await readSource(root, path)
    if (!text || !/\bclass\b/.test(text) || !/\bcode\b/.test(text)) continue
    const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true)
    for (const statement of source.statements) {
      if (!ts.isClassDeclaration(statement) || !statement.name) continue
      const exported = ts
        .getModifiers(statement)
        ?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)
      if (!exported) continue
      const fields = new Map<string, ts.Expression>()
      let superMessage: string | null = null
      for (const member of statement.members) {
        if (
          ts.isPropertyDeclaration(member) &&
          ts.isIdentifier(member.name) &&
          member.initializer
        )
          fields.set(member.name.text, member.initializer)
        if (ts.isConstructorDeclaration(member) && member.body)
          member.body.forEachChild(function visit(node) {
            if (
              ts.isCallExpression(node) &&
              node.expression.kind === ts.SyntaxKind.SuperKeyword
            )
              superMessage ??= stringOf(node.arguments[0])
            node.forEachChild(visit)
          })
      }
      const code = stringOf(fields.get('code'))
      if (!code) continue
      out.push({
        code,
        status:
          numberOf(fields.get('status')) ??
          numberOf(fields.get('statusCode')) ??
          numberOf(fields.get('httpStatus')),
        message: stringOf(fields.get('message')) ?? superMessage,
        retryable:
          fields.get('retryable')?.kind === ts.SyntaxKind.TrueKeyword
            ? true
            : fields.get('retryable')?.kind === ts.SyntaxKind.FalseKeyword
              ? false
              : null,
        state: 'active',
        source: 'class',
        path,
        line:
          source.getLineAndCharacterOfPosition(statement.getStart()).line + 1,
        symbol: statement.name.text,
      })
    }
  }
  return out
}

type OpenApiDocument = {
  paths?: Record<
    string,
    Record<string, { responses?: Record<string, unknown> }>
  >
  components?: { schemas?: Record<string, unknown> }
}

/**
 * Error codes from OpenAPI error responses: an enum or example on a `code`
 * property (top level or under `error`), with the response status. Returns
 * the codes and which operation raises each.
 */
export async function openApiErrors(
  root: string,
  file: string
): Promise<{ errors: DiscoveredError[]; raises: Map<string, Set<string>> }> {
  const text = await readSource(root, file)
  const errors = new Map<string, DiscoveredError>()
  const raises = new Map<string, Set<string>>()
  if (!text) return { errors: [], raises }
  const document = redactContract(
    file.endsWith('.json')
      ? JSON.parse(text)
      : parseYaml(text, { maxAliasCount: 50 })
  ) as OpenApiDocument
  const resolve = (value: unknown, depth = 0): unknown => {
    if (depth > 5 || !value || typeof value !== 'object') return value
    const ref = (value as { $ref?: unknown }).$ref
    if (typeof ref === 'string' && ref.startsWith('#/components/schemas/'))
      return resolve(document.components?.schemas?.[ref.slice(21)], depth + 1)
    return value
  }
  const codesFrom = (content: unknown): string[] => {
    const found = new Set<string>()
    const media =
      content && typeof content === 'object' ? Object.values(content) : []
    for (const entry of media as Record<string, unknown>[]) {
      const add = (value: unknown) => {
        if (typeof value === 'string' && value.length <= 300) found.add(value)
      }
      const fromExample = (example: unknown) => {
        if (!example || typeof example !== 'object') return
        const record = example as Record<string, unknown>
        add(record.code)
        if (record.error && typeof record.error === 'object')
          add((record.error as Record<string, unknown>).code)
      }
      fromExample(entry.example)
      for (const example of Object.values(
        (entry.examples as Record<string, { value?: unknown }>) ?? {}
      ))
        fromExample(example?.value)
      const schema = resolve(entry.schema) as
        Record<string, unknown> | undefined
      for (const holder of [
        schema,
        resolve((schema?.properties as Record<string, unknown>)?.error),
      ]) {
        const code = resolve(
          (
            (holder as Record<string, unknown> | undefined)?.properties as
              Record<string, unknown> | undefined
          )?.code
        ) as { enum?: unknown[]; example?: unknown } | undefined
        for (const value of code?.enum ?? []) add(value)
        add(code?.example)
      }
    }
    return [...found]
  }
  for (const [path, operations] of Object.entries(document.paths ?? {}))
    for (const [method, operation] of Object.entries(operations ?? {})) {
      if (!operation || typeof operation !== 'object') continue
      for (const [statusText, response] of Object.entries(
        operation.responses ?? {}
      )) {
        const status = Number(statusText)
        if (!(status >= 400)) continue
        const resolved = resolve(response) as {
          content?: unknown
          description?: string
        }
        for (const code of codesFrom(resolved?.content)) {
          if (!errors.has(code))
            errors.set(code, {
              code,
              status,
              message: resolved?.description
                ? bound(resolved.description, 500)
                : null,
              retryable: null,
              state: 'active',
              source: 'openapi',
              path: file,
              line: null,
              symbol: code,
            })
          const name = `${method.toUpperCase()} ${path}`
          raises.set(name, (raises.get(name) ?? new Set()).add(code))
        }
      }
    }
  return { errors: [...errors.values()], raises }
}

/** Finds the error codes a handler returns or throws, following calls a few levels. */
export class ErrorCallIndex {
  private readonly sources = new Map<string, ts.SourceFile | null>()
  constructor(
    private readonly root: string,
    private readonly files: ReadonlySet<string>,
    /** Error class name → code. */
    private readonly classCodes: ReadonlyMap<string, string>
  ) {}

  async source(path: string): Promise<ts.SourceFile | null> {
    if (!this.sources.has(path)) {
      const text = this.files.has(path)
        ? await readSource(this.root, path)
        : null
      this.sources.set(
        path,
        text
          ? ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true)
          : null
      )
    }
    return this.sources.get(path)!
  }

  private resolveModule(from: string, specifier: string): string | null {
    if (!specifier.startsWith('.')) return null
    const base = posix.normalize(posix.join(dirname(from), specifier))
    const stem = base.replace(/\.[cm]?js$/, '')
    return (
      [`${stem}.ts`, `${stem}.tsx`, `${stem}/index.ts`, base].find(
        (candidate) => this.files.has(candidate)
      ) ?? null
    )
  }

  /** Imports of a file: local name → module path and imported name (`*` for namespaces). */
  private imports(file: ts.SourceFile) {
    const out = new Map<string, { path: string; name: string }>()
    for (const statement of file.statements) {
      if (!ts.isImportDeclaration(statement) || !statement.importClause)
        continue
      const specifier = stringOf(statement.moduleSpecifier as ts.Expression)
      const path = specifier && this.resolveModule(file.fileName, specifier)
      if (!path) continue
      const bindings = statement.importClause.namedBindings
      if (bindings && ts.isNamespaceImport(bindings))
        out.set(bindings.name.text, { path, name: '*' })
      else if (bindings && ts.isNamedImports(bindings))
        for (const element of bindings.elements)
          out.set(element.name.text, {
            path,
            name: (element.propertyName ?? element.name).text,
          })
    }
    return out
  }

  /** A function body by exported or local name, following `export { a as b }` and re-exports. */
  async findFunction(
    path: string,
    name: string,
    depth = 0
  ): Promise<{ node: ts.Node; path: string } | null> {
    const file = await this.source(path)
    if (!file || depth > 4) return null
    for (const statement of file.statements) {
      if (
        ts.isFunctionDeclaration(statement) &&
        statement.name?.text === name &&
        statement.body
      )
        return { node: statement.body, path }
      if (ts.isVariableStatement(statement))
        for (const declaration of statement.declarationList.declarations)
          if (
            ts.isIdentifier(declaration.name) &&
            declaration.name.text === name &&
            declaration.initializer
          )
            return { node: declaration.initializer, path }
      if (ts.isExportDeclaration(statement)) {
        const specifier = stringOf(
          statement.moduleSpecifier as ts.Expression | undefined
        )
        const target = specifier ? this.resolveModule(path, specifier) : path
        if (!target) continue
        if (!statement.exportClause) {
          if (specifier) {
            const found = await this.findFunction(target, name, depth + 1)
            if (found) return found
          }
        } else if (ts.isNamedExports(statement.exportClause))
          for (const element of statement.exportClause.elements)
            if (element.name.text === name) {
              const local = (element.propertyName ?? element.name).text
              if (target !== path || local !== name) {
                const found = await this.findFunction(target, local, depth + 1)
                if (found) return found
              }
            }
      }
    }
    const imported = this.imports(file).get(name)
    if (imported && imported.name !== '*')
      return this.findFunction(imported.path, imported.name, depth + 1)
    return null
  }

  /** Codes returned or thrown under a node, following called functions up to three levels. */
  async codesIn(
    node: ts.Node,
    path: string,
    depth = 0,
    seen = new Set<string>()
  ): Promise<Set<string>> {
    const codes = new Set<string>()
    const file = await this.source(path)
    if (!file) return codes
    const imports = this.imports(file)
    const calls: { path: string; name: string }[] = []
    const visit = (child: ts.Node) => {
      if (ts.isCallExpression(child)) {
        const callee = child.expression
        const name = ts.isIdentifier(callee)
          ? callee.text
          : ts.isPropertyAccessExpression(callee)
            ? callee.name.text
            : null
        const literal = stringOf(child.arguments[0])
        if (
          name &&
          ERROR_METHOD.test(name) &&
          literal &&
          NAMESPACED.test(literal)
        )
          codes.add(literal)
        else if (ts.isIdentifier(callee)) {
          const imported = imports.get(callee.text)
          calls.push(
            imported && imported.name !== '*'
              ? { path: imported.path, name: imported.name }
              : { path, name: callee.text }
          )
        } else if (
          ts.isPropertyAccessExpression(callee) &&
          ts.isIdentifier(callee.expression)
        ) {
          const namespace = imports.get(callee.expression.text)
          if (namespace?.name === '*')
            calls.push({ path: namespace.path, name: callee.name.text })
        }
      }
      if (ts.isNewExpression(child) && ts.isIdentifier(child.expression)) {
        const code = this.classCodes.get(child.expression.text)
        if (code) codes.add(code)
      }
      ts.forEachChild(child, visit)
    }
    visit(node)
    if (depth >= MAX_DEPTH) return codes
    for (const call of calls) {
      const id = `${call.path}#${call.name}`
      if (seen.has(id) || seen.size >= MAX_VISITS) continue
      seen.add(id)
      const found = await this.findFunction(call.path, call.name)
      if (!found) continue
      for (const code of await this.codesIn(
        found.node,
        found.path,
        depth + 1,
        seen
      ))
        codes.add(code)
    }
    return codes
  }

  /** The handler argument of the route call on `line` of `path`. */
  async routeHandler(path: string, line: number): Promise<ts.Node | null> {
    const file = await this.source(path)
    if (!file) return null
    let handler: ts.Node | null = null
    const visit = (node: ts.Node) => {
      if (handler) return
      if (
        ts.isCallExpression(node) &&
        file.getLineAndCharacterOfPosition(node.getStart()).line + 1 === line &&
        node.arguments.length > 0
      ) {
        handler = node.arguments[node.arguments.length - 1]!
        return
      }
      ts.forEachChild(node, visit)
    }
    visit(file)
    return handler
  }

  /** Codes for a handler argument: an inline function, a name, or `module.name`. */
  async handlerCodes(path: string, handler: ts.Node): Promise<Set<string>> {
    if (ts.isArrowFunction(handler) || ts.isFunctionExpression(handler))
      return this.codesIn(handler, path)
    const file = await this.source(path)
    if (!file) return new Set()
    const imports = this.imports(file)
    let target: { path: string; name: string } | null = null
    if (ts.isIdentifier(handler)) {
      const imported = imports.get(handler.text)
      target =
        imported && imported.name !== '*'
          ? imported
          : { path, name: handler.text }
    } else if (
      ts.isPropertyAccessExpression(handler) &&
      ts.isIdentifier(handler.expression)
    ) {
      const namespace = imports.get(handler.expression.text)
      if (namespace?.name === '*')
        target = { path: namespace.path, name: handler.name.text }
    } else if (ts.isCallExpression(handler)) return this.codesIn(handler, path)
    if (!target) return new Set()
    const found = await this.findFunction(target.path, target.name)
    return found ? this.codesIn(found.node, found.path) : new Set()
  }
}

/** Keeps reader details free of stack traces, database details and raw provider responses. */
export function safeErrorDetails(
  details: Record<string, unknown>
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(redactContract(details) as Record<string, unknown>).filter(
      ([key]) => !UNSAFE_DETAIL.test(key)
    )
  )
}

export function errorEntity(
  error: DiscoveredError,
  container: string
): DocsContractEntity {
  return contractEntity({
    kind: 'error',
    container,
    name: error.code,
    adapter: ERRORS_ADAPTER,
    symbol: {
      path: error.path,
      name: error.symbol,
      kind: error.source === 'class' ? 'class' : 'error-code',
      language: error.source === 'openapi' ? null : 'typescript',
    },
    fingerprintType: 'error-catalog',
    details: safeErrorDetails({
      code: error.code,
      domain: error.code.includes('/') ? error.code.split('/')[0] : null,
      status: error.status,
      category: errorCategory(error.status, error.code),
      retryable: errorRetryable(error.status, error.retryable),
      message: error.message,
      state: error.state,
      ...(error.renamedTo ? { renamedTo: error.renamedTo } : {}),
      source: error.source,
      ...(error.line ? { line: error.line } : {}),
    }),
  })
}

/**
 * Error entities for the codes this project owns and `raises` relations
 * from endpoints and from the SDK methods that implement them. A code whose
 * prefix another project owns becomes a reference, never a second entity.
 */
export async function discoverErrors(input: {
  root: string
  files: readonly string[]
  openapiFiles: readonly string[]
  entities: readonly DocsContractEntity[]
  ownedPrefixes: readonly string[]
  containerOf: (path: string) => string
  warnings: string[]
}): Promise<{
  entities: DocsContractEntity[]
  references: DocsDiscoveryResult['references']
}> {
  const registry = await registryErrors(input.root, input.files, input.warnings)
  const classes = await classErrors(input.root, input.files)
  const openapi = await Promise.all(
    input.openapiFiles.map((file) =>
      openApiErrors(input.root, file).catch((error: unknown) => {
        input.warnings.push(
          `${file}: ${error instanceof Error ? error.message : 'unreadable OpenAPI file'}`
        )
        return { errors: [], raises: new Map<string, Set<string>>() }
      })
    )
  )
  const owned = new Set(
    input.ownedPrefixes.length
      ? input.ownedPrefixes
      : registry.map((error) => error.code.split('/')[0]!)
  )
  const ownsCode = (code: string) =>
    !code.includes('/') || owned.has(code.split('/')[0]!)
  const byCode = new Map<string, DocsContractEntity>()
  const references: DocsDiscoveryResult['references'] = []
  for (const error of [
    ...registry,
    ...classes,
    ...openapi.flatMap((entry) => entry.errors),
  ]) {
    if (byCode.has(error.code)) continue
    if (!ownsCode(error.code)) {
      references.push({ code: error.code, path: error.path, from: null })
      continue
    }
    byCode.set(error.code, errorEntity(error, input.containerOf(error.path)))
  }
  const classCodes = new Map(classes.map((error) => [error.symbol, error.code]))
  const index = new ErrorCallIndex(input.root, new Set(input.files), classCodes)
  const raisesByKey = new Map<string, Set<string>>()
  const addRaise = (entity: DocsContractEntity, code: string, path: string) => {
    const target = byCode.get(code)
    if (!target) {
      references.push({ code, path, from: entity.key })
      return
    }
    raisesByKey.set(
      entity.key,
      (raisesByKey.get(entity.key) ?? new Set()).add(target.key)
    )
  }
  for (const entity of input.entities) {
    if (entity.kind !== 'api-endpoint') continue
    const details = entity.details ?? {}
    let codes = new Set<string>()
    if (
      entity.adapter === 'express-routes' &&
      typeof details.line === 'number'
    ) {
      const handler = await index.routeHandler(entity.symbol.path, details.line)
      if (handler) codes = await index.handlerCodes(entity.symbol.path, handler)
    } else if (
      entity.adapter === 'nextjs-routes' &&
      typeof details.method === 'string'
    ) {
      const found = await index.findFunction(entity.symbol.path, details.method)
      if (found) codes = await index.codesIn(found.node, found.path)
    } else if (entity.adapter === 'openapi') {
      const name = `${String(details.method)} ${String(details.path)}`
      for (const entry of openapi)
        for (const code of entry.raises.get(name) ?? []) codes.add(code)
    }
    for (const code of codes) addRaise(entity, code, entity.symbol.path)
  }
  // An SDK method raises what the endpoint it implements raises.
  for (const entity of input.entities) {
    if (entity.kind !== 'sdk-method') continue
    const endpoint = entity.relations?.find(
      (relation) => relation.type === 'implements'
    )
    const inherited = endpoint ? raisesByKey.get(endpoint.toKey) : undefined
    if (inherited) raisesByKey.set(entity.key, new Set(inherited))
  }
  const linked = input.entities.map((entity) => {
    const raises = raisesByKey.get(entity.key)
    if (!raises?.size) return entity
    return {
      ...entity,
      relations: [
        ...(entity.relations ?? []).filter(
          (relation) => relation.type !== 'raises'
        ),
        ...[...raises]
          .sort()
          .map((toKey) => ({ type: 'raises' as const, toKey })),
      ].slice(0, 200),
    }
  })
  const seen = new Set<string>()
  return {
    entities: [
      ...linked,
      ...[...byCode.values()].sort((a, b) => a.key.localeCompare(b.key)),
    ],
    references: references
      .filter((reference) => {
        const id = `${reference.code}|${reference.from ?? reference.path}`
        if (seen.has(id)) return false
        seen.add(id)
        return true
      })
      .sort((a, b) => a.code.localeCompare(b.code)),
  }
}
