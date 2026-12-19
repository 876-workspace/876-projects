import ts from 'typescript'
import type { DocsContractEntity } from '@876/projects/contracts'
import { endpointEntities } from './express-routes.js'
import { listSourceFiles, readSource } from './shared.js'

export const NEXTJS_ROUTES_ADAPTER = 'nextjs-routes'
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const
const ROUTE_FILE = /(?:^|\/)(?:src\/)?app\/(?:(.+)\/)?route\.(?:ts|js)$/

export interface NextRoute {
  method: string
  path: string
  source: string
  dynamic: string[]
  appProxy: boolean
}

/** `app/api/projects/[projectId]/route.ts` becomes `/api/projects/[projectId]`. */
export function nextRoutePath(file: string): string | null {
  const match = ROUTE_FILE.exec(file)
  if (!match) return null
  const segments = (match[1] ?? '')
    .split('/')
    .filter(Boolean)
    .filter((segment) => !/^\(.*\)$/.test(segment) && !segment.startsWith('@'))
  return `/${segments.join('/')}`
}

function exportedMethods(source: ts.SourceFile): Map<string, ts.Node> {
  const out = new Map<string, ts.Node>()
  const isExported = (node: ts.Node) =>
    ts.canHaveModifiers(node) &&
    ts
      .getModifiers(node)
      ?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)
  for (const statement of source.statements) {
    if (
      ts.isFunctionDeclaration(statement) &&
      statement.name &&
      isExported(statement)
    )
      out.set(statement.name.text, statement)
    else if (ts.isVariableStatement(statement) && isExported(statement)) {
      for (const declaration of statement.declarationList.declarations)
        if (ts.isIdentifier(declaration.name))
          out.set(declaration.name.text, declaration)
    } else if (
      ts.isExportDeclaration(statement) &&
      statement.exportClause &&
      ts.isNamedExports(statement.exportClause)
    ) {
      for (const element of statement.exportClause.elements) {
        const local = (element.propertyName ?? element.name).text
        const declaration = source.statements.find(
          (candidate) =>
            (ts.isFunctionDeclaration(candidate) &&
              candidate.name?.text === local) ||
            (ts.isVariableStatement(candidate) &&
              candidate.declarationList.declarations.some(
                (d) => ts.isIdentifier(d.name) && d.name.text === local
              ))
        )
        out.set(element.name.text, declaration ?? element)
      }
    }
  }
  return out
}

/** A handler that forwards to another service: it calls fetch or a proxy helper. */
function forwards(node: ts.Node): boolean {
  let found = false
  const visit = (child: ts.Node) => {
    if (found) return
    if (ts.isCallExpression(child)) {
      const callee = child.expression.getText()
      if (/^fetch$|proxy|forward|upstream/i.test(callee)) {
        found = true
        return
      }
    }
    ts.forEachChild(child, visit)
  }
  visit(node)
  return found
}

/** Route handlers in `app/.../route.ts` files: exported GET, POST, PUT, PATCH, DELETE. */
export async function discoverNextRoutes(input: {
  root: string
  container: string
}): Promise<NextRoute[]> {
  const files = await listSourceFiles(input.root, input.container, (path) =>
    ROUTE_FILE.test(path)
  )
  const routes: NextRoute[] = []
  for (const file of files) {
    const local = file.slice(
      input.container === '.' ? 0 : input.container.length + 1
    )
    const path = nextRoutePath(local)
    const text = path !== null ? await readSource(input.root, file) : null
    if (path === null || !text) continue
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
    const methods = exportedMethods(source)
    for (const method of METHODS) {
      const handler = methods.get(method)
      if (!handler) continue
      routes.push({
        method,
        path,
        source: file,
        dynamic: [...path.matchAll(/\[\[?(?:\.{3})?([^\]]+)\]\]?/g)].map(
          (match) => match[1]!
        ),
        appProxy: forwards(handler),
      })
    }
  }
  return routes.sort(
    (a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method)
  )
}

export function nextEntities(
  container: string,
  routes: readonly NextRoute[]
): DocsContractEntity[] {
  return endpointEntities({
    container,
    adapter: NEXTJS_ROUTES_ADAPTER,
    routes: routes.map((route) => ({
      method: route.method,
      path: route.path,
      source: route.source,
      details: {
        framework: 'nextjs',
        ...(route.dynamic.length ? { dynamic: route.dynamic } : {}),
        ...(route.appProxy ? { appProxy: true } : {}),
      },
    })),
  })
}
