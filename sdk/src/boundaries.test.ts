import { readFileSync, existsSync } from 'node:fs'
import { dirname, resolve, relative } from 'node:path'
import ts from 'typescript'
import { builtinModules } from 'node:module'
import { describe, expect, it } from 'vitest'

const root = resolve(import.meta.dirname)
const packageRoot = resolve(root, '..')
const packageManifest = JSON.parse(
  readFileSync(resolve(packageRoot, 'package.json'), 'utf8')
)
const exportPolicy = JSON.parse(
  readFileSync(resolve(packageRoot, 'public-exports.json'), 'utf8')
) as {
  runtimeNeutral: string[]
  wildcardSources: Record<string, string[]>
}
const nodeModules = new Set(
  builtinModules.map((name) => name.replace(/^node:/, ''))
)
const forbiddenImport =
  /^(?:next(?:\/|$)|react(?:-dom)?(?:\/|$)|server-only$|@workos-inc\/|node:|@876\/(?!projects(?:\/|$)))/
const isForbidden = (specifier: string) =>
  forbiddenImport.test(specifier) || nodeModules.has(specifier)

function unwrap(node: ts.Expression): ts.Expression {
  return ts.isAsExpression(node) ||
    ts.isParenthesizedExpression(node) ||
    ts.isNonNullExpression(node)
    ? unwrap(node.expression)
    : node
}

function property(node: ts.Expression): string | undefined {
  const value = unwrap(node)
  if (ts.isIdentifier(value)) return value.text
  if (ts.isPropertyAccessExpression(value)) return value.name.text
  if (
    ts.isElementAccessExpression(value) &&
    value.argumentExpression &&
    ts.isStringLiteral(value.argumentExpression)
  )
    return value.argumentExpression.text
  return undefined
}

function inspect(source: string, path: string) {
  const ast = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true)
  const imports: string[] = []
  const errors: string[] = []
  function visit(node: ts.Node) {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      const specifier = node.moduleSpecifier.text
      const bindings = ts.isImportDeclaration(node)
        ? node.importClause?.namedBindings
        : node.exportClause
      const onlyTypes = ts.isImportDeclaration(node)
        ? node.importClause?.isTypeOnly
        : node.isTypeOnly
      const namedTypes =
        bindings &&
        (ts.isNamedImports(bindings) || ts.isNamedExports(bindings)) &&
        bindings.elements.length > 0 &&
        bindings.elements.every((entry) => entry.isTypeOnly)
      if (isForbidden(specifier)) errors.push(`host dependency: ${specifier}`)
      if (!onlyTypes && !namedTypes) imports.push(specifier)
    }
    if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) &&
          node.expression.text === 'require'))
    ) {
      const arg = node.arguments[0]
      if (arg && ts.isStringLiteral(arg)) imports.push(arg.text)
      else errors.push('computed module import')
    }
    if (
      ts.isPropertyAccessExpression(node) ||
      ts.isElementAccessExpression(node)
    )
      if (property(node) === 'env' && property(node.expression) === 'process') {
        // This one optional knob tunes HTTP request deadlines, not service discovery or credentials.
        const timeoutOverride =
          relative(root, path) === 'request-timeout.ts' &&
          ts.isPropertyAccessExpression(node.parent) &&
          node.parent.expression === node &&
          node.parent.name.text === 'PROJECTS_API_TIMEOUT_MS'
        if (!timeoutOverride) errors.push('deployment environment access')
      }
    if (
      ts.isVariableDeclaration(node) &&
      node.initializer &&
      property(node.initializer) === 'process' &&
      ts.isObjectBindingPattern(node.name)
    )
      if (
        node.name.elements.some(
          (entry) => (entry.propertyName ?? entry.name).getText(ast) === 'env'
        )
      )
        errors.push('deployment environment destructuring')
    ts.forEachChild(node, visit)
  }
  visit(ast)
  for (const specifier of imports)
    if (isForbidden(specifier)) errors.push(`host dependency: ${specifier}`)
  return { imports, errors }
}

function graph(entries: string[]) {
  const files = new Set<string>(),
    errors: string[] = []
  function visit(file: string) {
    if (files.has(file)) return
    files.add(file)
    const result = inspect(readFileSync(file, 'utf8'), file)
    for (const error of result.errors)
      errors.push(`${relative(root, file)}: ${error}`)
    for (const specifier of result.imports) {
      let path: string | undefined
      if (specifier.startsWith('.'))
        path = resolve(dirname(file), specifier.replace(/\.js$/, '.ts'))
      else if (
        specifier === '@876/projects' ||
        specifier.startsWith('@876/projects/')
      ) {
        const key =
          specifier === '@876/projects'
            ? '.'
            : '.' + specifier.slice('@876/projects'.length)
        for (const [exportKey, conditions] of Object.entries(
          packageManifest.exports
        )) {
          const target = (conditions as Record<string, string>)[
            'projects-source'
          ]
          if (exportKey === key) path = resolve(packageRoot, target)
          else if (exportKey.includes('*')) {
            const [prefix, suffix] = exportKey.split('*')
            if (key.startsWith(prefix) && key.endsWith(suffix))
              path = resolve(
                packageRoot,
                target.replace(
                  '*',
                  key.slice(prefix.length, suffix ? -suffix.length : undefined)
                )
              )
          }
        }
      }
      if (path && existsSync(path)) visit(path)
      else if (path && existsSync(path.replace(/\.ts$/, '.tsx')))
        visit(path.replace(/\.ts$/, '.tsx'))
    }
  }
  for (const entry of entries) visit(resolve(root, entry))
  return { files, errors }
}

describe('runtime-neutral Projects SDK boundary', () => {
  it.each([
    "import value from 'next/headers'",
    "export * from 'server-only'",
    "import('@876/core')",
    "require('react')",
    "import {readFile} from 'fs'",
    "import('@workos-inc/node')",
    'process.env.PROJECTS_URL',
    'globalThis.process?.env',
    '(globalThis as {process: {env: unknown}}).process.env',
    "globalThis['process']['env']",
    'const {env} = process',
  ])('rejects forbidden fixture: %s', (source) => {
    expect(inspect(source, 'fixture.ts').errors.length).toBeGreaterThan(0)
  })

  it('follows re-exports and transitive helpers from public authority and product entrypoints', () => {
    const entries = exportPolicy.runtimeNeutral
      .flatMap((key) =>
        key.includes('*')
          ? exportPolicy.wildcardSources[key]
          : [packageManifest.exports[key]['projects-source']]
      )
      .map((path) => relative(root, resolve(packageRoot, path)))
    const result = graph(entries)
    expect(result.files.size).toBeGreaterThan(100)
    expect(result.errors).toEqual([])
  })
})
