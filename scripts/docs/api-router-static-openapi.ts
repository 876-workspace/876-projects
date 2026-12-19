/**
 * pnpm tsx scripts/docs/api-router-static-openapi.ts <app-dir> --out <file>
 *
 * Reads the routes an Express app declares through its `createApiRouter`
 * helper (876 Core and Work) with the TypeScript compiler API, without
 * installing or importing the app, and writes them as an OpenAPI document:
 * path, method, operation id, summary, description, security tier, scope,
 * session permissions, request schema names and declared responses. Paths
 * get the prefix the router declares and the prefix `http/routes.ts` mounts
 * the router under. Anything the source does not state is left out.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'

import ts from 'typescript'

type Json = Record<string, unknown>

const METHODS = new Set(['get', 'post', 'put', 'patch', 'delete'])

function walk(directory: string, out: string[] = []): string[] {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '__tests__') continue
    const path = join(directory, entry.name)
    if (entry.isDirectory()) walk(path, out)
    else if (/\.ts$/.test(entry.name) && !/\.test\.ts$/.test(entry.name))
      out.push(path)
  }
  return out
}

function parse(path: string): ts.SourceFile {
  return ts.createSourceFile(
    path,
    readFileSync(path, 'utf8'),
    ts.ScriptTarget.Latest,
    true
  )
}

function text(
  node: ts.Expression | undefined,
  constants: Map<string, string>
): string | undefined {
  if (!node) return undefined
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))
    return node.text
  if (ts.isIdentifier(node)) return constants.get(node.text)
  if (ts.isPropertyAccessExpression(node)) return constants.get(node.getText())
  if (
    ts.isBinaryExpression(node) &&
    node.operatorToken.kind === ts.SyntaxKind.PlusToken
  ) {
    const left = text(node.left, constants)
    const right = text(node.right, constants)
    return left !== undefined && right !== undefined ? left + right : undefined
  }
  if (ts.isParenthesizedExpression(node))
    return text(node.expression, constants)
  if (ts.isAsExpression(node)) return text(node.expression, constants)
  return undefined
}

function property(
  object: ts.ObjectLiteralExpression,
  name: string
): ts.Expression | undefined {
  for (const entry of object.properties) {
    if (
      ts.isPropertyAssignment(entry) &&
      entry.name.getText().replace(/['"]/g, '') === name
    )
      return entry.initializer
    if (ts.isShorthandPropertyAssignment(entry) && entry.name.text === name)
      return entry.name
  }
  return undefined
}

/** String constants a module exports, keyed as `<alias>.<NAME>` for `import * as alias`. */
function moduleConstants(
  path: string,
  alias: string,
  into: Map<string, string>
) {
  let source: ts.SourceFile
  try {
    source = parse(path)
  } catch {
    return
  }
  const local = new Map<string, string>()
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue
    for (const declaration of statement.declarationList.declarations) {
      if (!ts.isIdentifier(declaration.name)) continue
      const value = text(declaration.initializer, local)
      if (value === undefined) continue
      local.set(declaration.name.text, value)
      into.set(`${alias}.${declaration.name.text}`, value)
    }
  }
}

function resolveImport(
  from: string,
  specifier: string,
  appRoot: string
): string | null {
  const base = specifier.startsWith('@/')
    ? join(appRoot, 'src', specifier.slice(2))
    : specifier.startsWith('.')
      ? resolve(dirname(from), specifier)
      : null
  if (!base) return null
  for (const candidate of [
    base.replace(/\.js$/, '.ts'),
    `${base}.ts`,
    join(base, 'index.ts'),
  ]) {
    try {
      readFileSync(candidate)
      return candidate
    } catch {
      continue
    }
  }
  return null
}

function securityOf(
  node: ts.Expression | undefined,
  constants: Map<string, string>
) {
  if (!node) return null
  const value = text(node, constants)
  if (value !== undefined) return { tier: value }
  if (ts.isObjectLiteralExpression(node)) {
    const out: Json = {}
    const kind = text(property(node, 'kind'), constants)
    if (kind) out.tier = kind
    const scope = text(property(node, 'scope'), constants)
    if (scope) out.scope = scope
    const permissions = property(node, 'sessionPermissions')
    if (permissions && ts.isArrayLiteralExpression(permissions))
      out.sessionPermissions = permissions.elements
        .map((element) => text(element, constants))
        .filter((entry): entry is string => Boolean(entry))
    return out
  }
  return null
}

function schemaName(node: ts.Expression | undefined): string | null {
  if (!node) return null
  if (ts.isIdentifier(node)) return node.text
  if (ts.isCallExpression(node))
    return node.getText().replace(/\s+/g, ' ').slice(0, 120)
  if (ts.isPropertyAccessExpression(node)) return node.getText()
  return null
}

function main() {
  const args = process.argv.slice(2)
  if (args.length !== 3 || args[1] !== '--out')
    throw new Error(
      'Usage: api-router-static-openapi.ts <app-dir> --out <file>'
    )
  const appRoot = resolve(args[0]!)
  const repoRoot = resolve(appRoot, '../..')
  const files = walk(join(appRoot, 'src'))

  // Mount prefixes: `router.use('/v1/x', createXRouter(…))` in http/routes.ts.
  const mounts = new Map<string, string>()
  const routesFile = join(appRoot, 'src/http/routes.ts')
  try {
    const source = parse(routesFile)
    const visit = (node: ts.Node) => {
      if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        node.expression.name.text === 'use' &&
        node.arguments.length >= 2
      ) {
        const prefix = text(node.arguments[0], new Map())
        const target = node.arguments[1]
        if (
          prefix &&
          target &&
          ts.isCallExpression(target) &&
          ts.isIdentifier(target.expression)
        )
          mounts.set(target.expression.text, prefix)
      }
      ts.forEachChild(node, visit)
    }
    visit(source)
  } catch {
    // No routes file: routers mount at the root.
  }

  const paths: Record<string, Record<string, Json>> = {}
  let operations = 0
  for (const file of files) {
    const body = readFileSync(file, 'utf8')
    if (!body.includes('createApiRouter(')) continue
    const source = parse(file)
    const constants = new Map<string, string>()
    for (const statement of source.statements) {
      if (
        !ts.isImportDeclaration(statement) ||
        !ts.isStringLiteral(statement.moduleSpecifier)
      )
        continue
      const bindings = statement.importClause?.namedBindings
      if (bindings && ts.isNamespaceImport(bindings)) {
        const target = resolveImport(
          file,
          statement.moduleSpecifier.text,
          appRoot
        )
        if (target) moduleConstants(target, bindings.name.text, constants)
      }
    }
    for (const statement of source.statements)
      if (ts.isVariableStatement(statement))
        for (const declaration of statement.declarationList.declarations)
          if (ts.isIdentifier(declaration.name)) {
            const value = text(declaration.initializer, constants)
            if (value !== undefined) constants.set(declaration.name.text, value)
          }

    const routers = new Map<
      string,
      {
        prefix: string
        tag?: string
        security?: Json | null
        resource?: string
        mount: string
      }
    >()
    const visit = (node: ts.Node, enclosing: string | null) => {
      let current = enclosing
      if (ts.isFunctionDeclaration(node) && node.name) current = node.name.text
      if (
        ts.isVariableDeclaration(node) &&
        ts.isIdentifier(node.name) &&
        node.initializer &&
        ts.isCallExpression(node.initializer) &&
        node.initializer.expression.getText() === 'createApiRouter'
      ) {
        const options = node.initializer.arguments[0]
        const mount = (current && mounts.get(current)) ?? ''
        if (options && ts.isObjectLiteralExpression(options))
          routers.set(node.name.text, {
            prefix: text(property(options, 'prefix'), constants) ?? '',
            tag: text(property(options, 'tag'), constants),
            security: securityOf(property(options, 'security'), constants),
            resource: text(property(options, 'resource'), constants),
            mount,
          })
        else routers.set(node.name.text, { prefix: '', mount })
      }
      if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        ts.isIdentifier(node.expression.expression) &&
        METHODS.has(node.expression.name.text) &&
        routers.has(node.expression.expression.text) &&
        node.arguments[0] &&
        ts.isObjectLiteralExpression(node.arguments[0])
      ) {
        const router = routers.get(node.expression.expression.text)!
        const spec = node.arguments[0]
        const method = node.expression.name.text
        const routePath = text(property(spec, 'path'), constants)
        if (routePath !== undefined) {
          const full =
            `${router.mount}${router.prefix}${routePath === '/' && (router.mount || router.prefix) ? '' : routePath}` ||
            '/'
          const operation: Json = {
            'x-source': {
              path: relative(repoRoot, file),
              line:
                source.getLineAndCharacterOfPosition(node.getStart()).line + 1,
            },
          }
          const operationId = text(property(spec, 'operationId'), constants)
          if (operationId) operation.operationId = operationId
          if (router.tag) operation.tags = [router.tag]
          for (const key of ['summary', 'description']) {
            const value = text(property(spec, key), constants)
            if (value) operation[key] = value
          }
          const security =
            securityOf(property(spec, 'security'), constants) ?? router.security
          if (security) operation['x-security'] = security
          const scope =
            text(property(spec, 'scope'), constants) ??
            (router.resource
              ? `core.${router.resource}.${method === 'get' ? 'read' : 'write'}`
              : undefined)
          if (scope && !(security && 'scope' in security))
            operation['x-scope'] = scope
          const request = property(spec, 'request')
          if (request && ts.isObjectLiteralExpression(request)) {
            const names: Json = {}
            for (const key of ['params', 'query', 'body']) {
              const name = schemaName(property(request, key))
              if (name) names[key] = name
            }
            if (Object.keys(names).length)
              operation['x-request-schemas'] = names
          }
          const parameters = [...full.matchAll(/:([A-Za-z_]\w*)/g)].map(
            (match) => ({
              name: match[1],
              in: 'path',
              required: true,
              schema: { type: 'string' },
            })
          )
          if (parameters.length) operation.parameters = parameters
          const responses = property(spec, 'responses')
          if (responses && ts.isObjectLiteralExpression(responses)) {
            const out: Json = {}
            for (const entry of responses.properties) {
              if (!ts.isPropertyAssignment(entry)) continue
              const status = entry.name.getText().replace(/['"]/g, '')
              const value = entry.initializer
              const response: Json = {}
              if (ts.isObjectLiteralExpression(value)) {
                const description = text(
                  property(value, 'description'),
                  constants
                )
                if (description) response.description = description
                const schema = schemaName(property(value, 'schema'))
                if (schema) response['x-schema'] = schema
              }
              out[status] = response
            }
            operation.responses = out
          }
          paths[full] ??= {}
          paths[full]![method] = operation
          operations += 1
        }
      }
      ts.forEachChild(node, (child) => visit(child, current))
    }
    visit(source, null)
  }
  const document = {
    openapi: '3.1.0',
    info: { title: relative(repoRoot, appRoot), version: 'source' },
    'x-generated':
      'static source read by scripts/docs/api-router-static-openapi.ts; routes declared through createApiRouter only',
    paths: Object.fromEntries(
      Object.entries(paths).sort(([a], [b]) => a.localeCompare(b))
    ),
  }
  writeFileSync(args[2]!, `${JSON.stringify(document, null, 2)}\n`)
  process.stdout.write(
    `${operations} operations on ${Object.keys(paths).length} paths. Wrote ${args[2]}.\n`
  )
}

main()
