import { dirname, posix } from 'node:path'
import ts from 'typescript'
import type { DocsContractEntity } from '@876/projects/contracts'
import {
  apiResourceKey,
  bound,
  contractEntity,
  fingerprint,
  listSourceFiles,
  readSource,
  resourceSegment,
} from './shared.js'

export const EXPRESS_ROUTES_ADAPTER = 'express-routes'
const ROUTE_METHODS = new Set([
  'get',
  'post',
  'put',
  'patch',
  'delete',
  'all',
  'head',
  'options',
])
const MAX_ROUTES = 5000

export interface ExpressRoute {
  method: string
  path: string
  middleware: string[]
  schema: string | null
  handler: string | null
  source: string
  line: number
}

type RouterNode = {
  id: string
  file: string
  isApp: boolean
  middleware: string[]
  routes: (Omit<ExpressRoute, 'path'> & { local: string })[]
  /** `target` is the mounted router's node id. */
  mounts: { prefix: string; target: string; middleware: string[] }[]
}

type FileModel = {
  path: string
  source: ts.SourceFile
  /** scope + '#' + variable name → router node id. */
  routers: Map<string, string>
  /** Exported or local function name → node id of the router it returns. */
  factories: Map<string, string>
  imports: Map<string, { specifier: string; name: string }>
  reexports: { specifier: string; names: Map<string, string> | null }[]
  localExports: Map<string, string>
}

function isRouterCall(
  node: ts.Expression | undefined
): 'app' | 'router' | null {
  if (!node || !ts.isCallExpression(node)) return null
  const callee = node.expression
  if (ts.isIdentifier(callee)) {
    if (callee.text === 'express') return 'app'
    if (callee.text === 'Router') return 'router'
  }
  if (
    ts.isPropertyAccessExpression(callee) &&
    callee.name.text === 'Router' &&
    ts.isIdentifier(callee.expression)
  )
    return 'router'
  return null
}

function enclosingFunction(node: ts.Node): string {
  let current: ts.Node | undefined = node.parent
  while (current) {
    if (ts.isFunctionDeclaration(current) && current.name)
      return current.name.text
    if (
      (ts.isArrowFunction(current) || ts.isFunctionExpression(current)) &&
      ts.isVariableDeclaration(current.parent) &&
      ts.isIdentifier(current.parent.name)
    )
      return current.parent.name.text
    if (ts.isMethodDeclaration(current) && ts.isIdentifier(current.name))
      return current.name.text
    current = current.parent
  }
  return ''
}

function literalText(node: ts.Node | undefined): string | null {
  if (!node) return null
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))
    return node.text
  return null
}

function middlewareNames(node: ts.Expression): {
  names: string[]
  schema: string | null
} {
  if (ts.isIdentifier(node)) return { names: [node.text], schema: null }
  if (ts.isPropertyAccessExpression(node))
    return { names: [node.getText()], schema: null }
  if (ts.isArrayLiteralExpression(node)) {
    const names: string[] = []
    let schema: string | null = null
    for (const element of node.elements) {
      const inner = ts.isSpreadElement(element) ? element.expression : element
      const found = middlewareNames(inner)
      names.push(...found.names)
      schema ??= found.schema
    }
    return { names, schema }
  }
  if (ts.isSpreadElement(node)) return middlewareNames(node.expression)
  if (ts.isCallExpression(node)) {
    const callee = node.expression.getText()
    const schemaArgument = /valid|schema|parse/i.test(callee)
      ? node.arguments.find(
          (argument) =>
            ts.isIdentifier(argument) || ts.isPropertyAccessExpression(argument)
        )
      : undefined
    return {
      names: [bound(callee, 120)],
      schema: schemaArgument ? schemaArgument.getText() : null,
    }
  }
  return { names: [], schema: null }
}

function joinPaths(prefix: string, path: string): string {
  const joined = `${prefix}/${path}`.replace(/\/+/g, '/')
  return joined.length > 1 ? joined.replace(/\/$/, '') : joined
}

function resolveModule(
  files: Map<string, FileModel>,
  from: string,
  specifier: string
): FileModel | null {
  if (!specifier.startsWith('.')) return null
  const base = posix.normalize(posix.join(dirname(from), specifier))
  const stem = base.replace(/\.[cm]?js$/, '')
  for (const candidate of [
    `${stem}.ts`,
    `${stem}.tsx`,
    `${stem}/index.ts`,
    base,
  ])
    if (files.has(candidate)) return files.get(candidate)!
  return null
}

function parseFile(path: string, text: string): FileModel {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true)
  const model: FileModel = {
    path,
    source,
    routers: new Map(),
    factories: new Map(),
    imports: new Map(),
    reexports: [],
    localExports: new Map(),
  }
  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement)) {
      const specifier = literalText(statement.moduleSpecifier)
      const clause = statement.importClause
      if (!specifier || !clause) continue
      if (clause.name)
        model.imports.set(clause.name.text, { specifier, name: 'default' })
      if (clause.namedBindings && ts.isNamedImports(clause.namedBindings))
        for (const element of clause.namedBindings.elements)
          model.imports.set(element.name.text, {
            specifier,
            name: (element.propertyName ?? element.name).text,
          })
    } else if (ts.isExportDeclaration(statement)) {
      const specifier = literalText(statement.moduleSpecifier)
      if (!statement.exportClause) {
        if (specifier) model.reexports.push({ specifier, names: null })
      } else if (ts.isNamedExports(statement.exportClause)) {
        const names = new Map<string, string>()
        for (const element of statement.exportClause.elements)
          names.set(
            element.name.text,
            (element.propertyName ?? element.name).text
          )
        if (specifier) model.reexports.push({ specifier, names })
        else
          for (const [exported, local] of names)
            model.localExports.set(exported, local)
      }
    }
  }
  return model
}

/**
 * Reads Express routers with the TypeScript parser: `express()`,
 * `express.Router()`, `router.<method>`, `router.route`, `app.use` and
 * `router.use`, following imported routers and router factories across
 * files and joining mount prefixes into full paths.
 */
export async function discoverExpressRoutes(input: {
  root: string
  container: string
  files?: string[]
}): Promise<{ routes: ExpressRoute[]; warnings: string[] }> {
  const paths =
    input.files ??
    (await listSourceFiles(
      input.root,
      input.container,
      (path) =>
        /\.(?:[cm]?ts|tsx)$/.test(path) &&
        !/\.(?:test|spec)\.|\.d\.ts$/.test(path)
    ))
  const files = new Map<string, FileModel>()
  for (const path of paths) {
    const text = await readSource(input.root, path)
    if (text && /\b(?:express|Router)\b/.test(text))
      files.set(path, parseFile(path, text))
  }
  // Files without express may still re-export routers.
  for (const path of paths) {
    if (files.has(path)) continue
    const text = await readSource(input.root, path)
    if (text && /\bexport\b[^;]*\bfrom\b/.test(text))
      files.set(path, parseFile(path, text))
  }

  const nodes = new Map<string, RouterNode>()
  const warnings: string[] = []
  // Pass 1: router variables and factories.
  for (const model of files.values()) {
    const visit = (node: ts.Node) => {
      if (
        ts.isVariableDeclaration(node) &&
        ts.isIdentifier(node.name) &&
        node.initializer
      ) {
        const kind = isRouterCall(node.initializer)
        if (kind) {
          const scope = enclosingFunction(node)
          const id = `${model.path}#${scope}#${node.name.text}`
          nodes.set(id, {
            id,
            file: model.path,
            isApp: kind === 'app',
            middleware: [],
            routes: [],
            mounts: [],
          })
          model.routers.set(`${scope}#${node.name.text}`, id)
        }
      }
      if (ts.isReturnStatement(node) && node.expression) {
        const scope = enclosingFunction(node)
        if (scope && ts.isIdentifier(node.expression)) {
          const id = model.routers.get(`${scope}#${node.expression.text}`)
          if (id) model.factories.set(scope, id)
        } else if (scope && isRouterCall(node.expression)) {
          const id = `${model.path}#${scope}#<return>`
          nodes.set(id, {
            id,
            file: model.path,
            isApp: false,
            middleware: [],
            routes: [],
            mounts: [],
          })
          model.factories.set(scope, id)
        }
      }
      ts.forEachChild(node, visit)
    }
    visit(model.source)
  }

  const exportedNode = (
    model: FileModel,
    name: string,
    seen: Set<string>
  ): string | null => {
    const key = `${model.path}:${name}`
    if (seen.has(key)) return null
    seen.add(key)
    const local = model.localExports.get(name) ?? name
    const direct =
      model.routers.get(`#${local}`) ?? model.factories.get(local) ?? null
    if (direct) return direct
    const imported = model.imports.get(local)
    if (imported) {
      const target = resolveModule(files, model.path, imported.specifier)
      if (target) return exportedNode(target, imported.name, seen)
    }
    for (const reexport of model.reexports) {
      const target = resolveModule(files, model.path, reexport.specifier)
      if (!target) continue
      if (reexport.names) {
        const original = reexport.names.get(name)
        if (original) {
          const found = exportedNode(target, original, seen)
          if (found) return found
        }
      } else {
        const found = exportedNode(target, name, seen)
        if (found) return found
      }
    }
    return null
  }

  const resolveRef = (
    model: FileModel,
    scope: string,
    expression: ts.Expression
  ) => {
    let name: string | null = null
    if (ts.isIdentifier(expression)) name = expression.text
    else if (
      ts.isCallExpression(expression) &&
      ts.isIdentifier(expression.expression)
    )
      name = expression.expression.text
    if (!name) return null
    return (
      model.routers.get(`${scope}#${name}`) ??
      model.routers.get(`#${name}`) ??
      model.factories.get(name) ??
      (() => {
        const imported = model.imports.get(name)
        if (!imported) return null
        const target = resolveModule(files, model.path, imported.specifier)
        return target ? exportedNode(target, imported.name, new Set()) : null
      })()
    )
  }

  // Pass 2: routes and mounts.
  const mounted = new Set<string>()
  for (const model of files.values()) {
    const visit = (node: ts.Node) => {
      if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression)
      ) {
        const verb = node.expression.name.text
        let target = node.expression.expression
        let routePath: string | null = null
        // router.route('/x').get(...).post(...): skip earlier verbs in the
        // chain, then read the route() call's path.
        while (
          ts.isCallExpression(target) &&
          ts.isPropertyAccessExpression(target.expression) &&
          ROUTE_METHODS.has(target.expression.name.text)
        )
          target = target.expression.expression
        if (
          ts.isCallExpression(target) &&
          ts.isPropertyAccessExpression(target.expression) &&
          target.expression.name.text === 'route'
        ) {
          routePath = literalText(target.arguments[0])
          target = target.expression.expression
        }
        if (ts.isIdentifier(target)) {
          const scope = enclosingFunction(node)
          const id =
            model.routers.get(`${scope}#${target.text}`) ??
            model.routers.get(`#${target.text}`)
          const router = id ? nodes.get(id) : undefined
          if (router && (ROUTE_METHODS.has(verb) || verb === 'use')) {
            const args = [...node.arguments]
            const first = literalText(args[0])
            if (verb === 'use') {
              const prefix = first ?? ''
              const rest = first !== null ? args.slice(1) : args
              const chain: string[] = []
              for (const argument of rest) {
                const ref = resolveRef(model, scope, argument)
                if (ref && ref !== router.id) {
                  router.mounts.push({
                    prefix,
                    target: ref,
                    middleware: [...chain],
                  })
                  mounted.add(ref)
                } else {
                  const found = middlewareNames(argument)
                  if (prefix) chain.push(...found.names)
                  else router.middleware.push(...found.names)
                }
              }
            } else {
              const path = routePath ?? first
              if (path !== null) {
                const rest = routePath !== null ? args : args.slice(1)
                const handler = rest.at(-1)
                const middleware: string[] = []
                let schema: string | null = null
                for (const argument of rest.slice(0, -1)) {
                  const found = middlewareNames(argument)
                  middleware.push(...found.names)
                  schema ??= found.schema
                }
                router.routes.push({
                  method: verb.toUpperCase(),
                  local: path,
                  middleware,
                  schema,
                  handler: handler ? bound(handler.getText(), 200) : null,
                  source: model.path,
                  line:
                    model.source.getLineAndCharacterOfPosition(node.getStart())
                      .line + 1,
                })
              }
            }
          }
        }
      }
      ts.forEachChild(node, visit)
    }
    visit(model.source)
  }

  const routes: ExpressRoute[] = []
  const roots = [...nodes.values()].filter(
    (node) => node.isApp || !mounted.has(node.id)
  )
  const hasApp = roots.some((node) => node.isApp)
  const walk = (
    node: RouterNode,
    prefix: string,
    inherited: string[],
    trail: Set<string>
  ) => {
    if (trail.has(node.id) || routes.length >= MAX_ROUTES) return
    const next = new Set(trail).add(node.id)
    const middleware = [...inherited, ...node.middleware]
    for (const route of node.routes)
      routes.push({
        method: route.method,
        path: joinPaths(prefix, route.local),
        middleware: [...middleware, ...route.middleware],
        schema: route.schema,
        handler: route.handler,
        source: route.source,
        line: route.line,
      })
    for (const mount of node.mounts) {
      const child = nodes.get(mount.target)
      if (child)
        walk(
          child,
          joinPaths(prefix, mount.prefix),
          [...middleware, ...mount.middleware],
          next
        )
    }
  }
  for (const root of roots) {
    if (hasApp && !root.isApp) {
      if (root.routes.length || root.mounts.length)
        warnings.push(
          `Router ${root.id.split('#').at(-1)} in ${root.file} is not mounted on an app; its paths are relative.`
        )
    }
    walk(root, '', [], new Set())
  }
  const unique = new Map<string, ExpressRoute>()
  for (const route of routes) {
    const key = `${route.method} ${route.path}`
    if (!unique.has(key)) unique.set(key, route)
  }
  return {
    routes: [...unique.values()].sort(
      (a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method)
    ),
    warnings,
  }
}

/** Endpoint entities, grouped under one API Resource per first resource segment. */
export function endpointEntities(input: {
  container: string
  adapter: string
  routes: readonly {
    method: string
    path: string
    source: string
    details: Record<string, unknown>
  }[]
}): DocsContractEntity[] {
  const { container, adapter } = input
  const out: DocsContractEntity[] = []
  const resources = new Map<string, { source: string; endpoints: string[] }>()
  for (const route of input.routes) {
    const resource = resourceSegment(route.path)
    const name = `${route.method} ${route.path}`
    const group = resources.get(resource) ?? {
      source: route.source,
      endpoints: [],
    }
    group.endpoints.push(name)
    resources.set(resource, group)
    out.push(
      contractEntity({
        kind: 'api-endpoint',
        container,
        name,
        adapter,
        symbol: {
          path: route.source,
          name,
          kind: 'http-route',
          language: 'typescript',
        },
        fingerprintType: 'openapi-operation',
        parentKey: apiResourceKey(container, resource),
        details: {
          method: route.method,
          path: route.path,
          resource,
          ...route.details,
        },
      })
    )
  }
  for (const [resource, group] of resources)
    out.unshift({
      key: apiResourceKey(container, resource),
      kind: 'api-resource',
      name: resource,
      adapter,
      container,
      symbol: { path: group.source, name: resource, kind: 'resource' },
      fingerprint: fingerprint('openapi-operation', {
        resource,
        endpoints: group.endpoints.sort(),
      }),
      fingerprintType: 'openapi-operation',
      details: { endpoints: group.endpoints.length },
    })
  return out
}

export function expressEntities(
  container: string,
  routes: readonly ExpressRoute[]
): DocsContractEntity[] {
  return endpointEntities({
    container,
    adapter: EXPRESS_ROUTES_ADAPTER,
    routes: routes.map((route) => ({
      method: route.method,
      path: route.path,
      source: route.source,
      details: {
        middleware: route.middleware,
        ...(route.schema ? { schema: route.schema } : {}),
        ...(route.handler ? { handler: route.handler } : {}),
        line: route.line,
      },
    })),
  })
}
