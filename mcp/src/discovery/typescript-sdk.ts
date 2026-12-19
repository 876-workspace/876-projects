import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import ts from 'typescript'
import {
  contractEntityKey,
  type DocsContractEntity,
  type TypedocSnapshot,
} from '@876/projects/contracts'
import {
  MAX_SIGNATURE_TEXT,
  MAX_TYPE_TEXT,
  bound,
  contractEntity,
  joinRepoPath,
  readSource,
  repoPath,
} from './shared.js'

export const TYPESCRIPT_SDK_ADAPTER = 'typescript-sdk'
const MAX_RESOURCES = 200
const MAX_METHODS = 100
const MAX_TYPES = 500
const MAX_PROPERTIES = 200
const TYPE_DEPTH = 2
const HTTP_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'])

export type SdkClassification = { sdk: boolean; reason: string }

export interface SdkParameter {
  name: string
  type: string
  required: boolean
  default: string | null
}

export interface SdkMethod {
  /** `resource.method`. */
  name: string
  resource: string
  method: string
  signature: string
  parameters: SdkParameter[]
  returns: string
  source: string
  /** The HTTP request the body makes, when it names a literal method and path. */
  request: { method: string; path: string } | null
  types: string[]
}

export interface SdkType {
  name: string
  kind: 'interface' | 'type' | 'enum' | 'class'
  source: string
  properties: { name: string; type: string; required: boolean }[]
  members: string[]
}

export interface SdkDiscovery {
  container: string
  packageName: string
  packageVersion: string | null
  classification: SdkClassification
  entries: string[]
  client: string | null
  resources: { name: string; source: string; methods: SdkMethod[] }[]
  types: SdkType[]
  warnings: string[]
}

type PackageJson = {
  name?: string
  version?: string
  main?: string
  types?: string
  typings?: string
  exports?: unknown
  '876'?: { kind?: string }
}

function pickCondition(value: unknown): string | null {
  if (typeof value === 'string') return value
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  for (const condition of [
    'projects-source',
    'types',
    'import',
    'module',
    'default',
    'require',
  ]) {
    if (condition in record) {
      const picked = pickCondition(record[condition])
      if (picked) return picked
    }
  }
  return null
}

/** Source files behind a target such as `./dist/index.d.ts`. */
function sourceCandidates(target: string): string[] {
  const clean = target.replace(/^\.\//, '')
  const stem = clean.replace(/\.d\.[cm]?ts$|\.[cm]?[jt]sx?$/, '')
  const asSource = stem.replace(/^(?:dist|build|lib|out)\//, 'src/')
  return [
    ...(/\.[cm]?tsx?$/.test(clean) && !clean.endsWith('.d.ts') ? [clean] : []),
    `${asSource}.ts`,
    `${asSource}.tsx`,
    `${asSource}/index.ts`,
    `${stem}.ts`,
    `${stem}.d.ts`,
    clean,
  ]
}

/** Entry files from `exports` (projects-source, then types), else `main` and `types`. */
export function packageEntries(
  root: string,
  container: string,
  pkg: PackageJson
): string[] {
  const targets: string[] = []
  const exportsField = pkg.exports
  if (typeof exportsField === 'string') targets.push(exportsField)
  else if (exportsField && typeof exportsField === 'object') {
    const record = exportsField as Record<string, unknown>
    const subpaths = Object.keys(record).some((key) => key.startsWith('.'))
      ? record
      : { '.': record }
    for (const [subpath, value] of Object.entries(subpaths)) {
      if (subpath.includes('*') || subpath.endsWith('package.json')) continue
      const picked = pickCondition(value)
      if (picked) targets.push(picked)
    }
  }
  if (targets.length === 0)
    for (const field of [pkg.types, pkg.typings, pkg.main])
      if (field) targets.push(field)
  if (targets.length === 0) targets.push('src/index.ts', 'index.ts')
  const entries: string[] = []
  for (const target of targets) {
    const found = sourceCandidates(target).find((candidate) =>
      existsSync(resolve(root, joinRepoPath(container, candidate)))
    )
    if (found) {
      const path = joinRepoPath(container, found)
      if (!entries.includes(path)) entries.push(path)
    }
  }
  return entries
}

function typeText(checker: ts.TypeChecker, type: ts.Type): string {
  return bound(
    checker.typeToString(
      type,
      undefined,
      ts.TypeFormatFlags.NoTruncation |
        ts.TypeFormatFlags.UseAliasDefinedOutsideCurrentScope
    ),
    MAX_TYPE_TEXT
  )
}

function promisedType(checker: ts.TypeChecker, type: ts.Type): ts.Type {
  const awaited = (
    checker as ts.TypeChecker & {
      getPromisedTypeOfPromise?: (type: ts.Type) => ts.Type | undefined
    }
  ).getPromisedTypeOfPromise?.(type)
  return awaited ?? type
}

function callSignatures(checker: ts.TypeChecker, type: ts.Type) {
  return checker.getSignaturesOfType(type, ts.SignatureKind.Call)
}

/** Function-valued properties of a type, which a resource exposes as methods. */
function methodProperties(checker: ts.TypeChecker, type: ts.Type, at: ts.Node) {
  return checker
    .getPropertiesOfType(type)
    .filter((property) => !property.getName().startsWith('_'))
    .filter((property) => {
      const declaration =
        property.valueDeclaration ?? property.declarations?.[0]
      if (
        declaration &&
        ts.canHaveModifiers(declaration) &&
        ts
          .getModifiers(declaration)
          ?.some(
            (modifier) =>
              modifier.kind === ts.SyntaxKind.PrivateKeyword ||
              modifier.kind === ts.SyntaxKind.ProtectedKeyword
          )
      )
        return false
      return (
        callSignatures(checker, checker.getTypeOfSymbolAtLocation(property, at))
          .length > 0
      )
    })
}

const PRIMITIVE =
  ts.TypeFlags.StringLike |
  ts.TypeFlags.NumberLike |
  ts.TypeFlags.BooleanLike |
  ts.TypeFlags.BigIntLike |
  ts.TypeFlags.ESSymbolLike |
  ts.TypeFlags.EnumLike |
  ts.TypeFlags.Void |
  ts.TypeFlags.Undefined |
  ts.TypeFlags.Null |
  ts.TypeFlags.Any |
  ts.TypeFlags.Unknown |
  ts.TypeFlags.Never

/**
 * A resource is an object or class instance declared in the package whose
 * properties include methods. Primitives, functions and library types
 * (strings, dates, maps) are not resources.
 */
function isResourceType(
  checker: ts.TypeChecker,
  type: ts.Type,
  at: ts.Node,
  declaredHere: (file: string) => boolean
) {
  if (type.flags & PRIMITIVE) return false
  if (type.isUnion() || type.isIntersection()) return false
  if (checker.isArrayType(type) || checker.isTupleType(type)) return false
  if (callSignatures(checker, type).length > 0) return false
  const declaration = type.getSymbol()?.declarations?.[0]
  if (!declaration || !declaredHere(declaration.getSourceFile().fileName))
    return false
  return methodProperties(checker, type, at).length > 0
}

/** The literal HTTP method and path a method body sends, if it names them. */
export function requestOf(body: ts.Node | undefined): {
  method: string
  path: string
} | null {
  if (!body) return null
  let found: { method: string; path: string } | null = null
  const text = (node: ts.Node): string | null => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))
      return node.text
    if (ts.isTemplateExpression(node)) {
      let out = node.head.text
      for (const span of node.templateSpans) out += `{}${span.literal.text}`
      return out
    }
    return null
  }
  const visit = (node: ts.Node) => {
    if (found) return
    if (ts.isCallExpression(node)) {
      let method: string | null = null
      let path: string | null = null
      const consider = (value: ts.Node) => {
        const literal = text(value)
        if (literal !== null) {
          if (!method && HTTP_METHODS.has(literal.toUpperCase()))
            method = literal.toUpperCase()
          else if (!path && literal.startsWith('/')) path = literal
          return
        }
        if (ts.isObjectLiteralExpression(value))
          for (const property of value.properties)
            if (
              ts.isPropertyAssignment(property) &&
              ts.isIdentifier(property.name) &&
              (property.name.text === 'method' ||
                property.name.text === 'path' ||
                property.name.text === 'url')
            )
              consider(property.initializer)
      }
      for (const argument of node.arguments) consider(argument)
      const callee = node.expression
      if (!method && ts.isPropertyAccessExpression(callee)) {
        const name = callee.name.text.toUpperCase()
        if (HTTP_METHODS.has(name)) method = name
      }
      if (method && path) {
        found = { method, path }
        return
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(body)
  return found
}

function bodyOf(declaration: ts.Declaration | undefined): ts.Node | undefined {
  if (!declaration) return undefined
  if (
    ts.isMethodDeclaration(declaration) ||
    ts.isFunctionDeclaration(declaration)
  )
    return declaration.body
  if (
    ts.isPropertyAssignment(declaration) ||
    ts.isPropertyDeclaration(declaration)
  )
    return declaration.initializer
  if (ts.isShorthandPropertyAssignment(declaration)) return declaration
  return declaration
}

function sourceOf(root: string, node: ts.Node | undefined): string {
  return node ? repoPath(root, node.getSourceFile().fileName) : '.'
}

function inPackage(root: string, container: string, file: string): boolean {
  const path = repoPath(root, file)
  return (
    !path.includes('node_modules/') &&
    (container === '.' ||
      path === container ||
      path.startsWith(`${container}/`))
  )
}

/**
 * Reads a TypeScript package with the compiler API and returns its client,
 * resources, methods and the public types their signatures use. A package
 * is an SDK when policy says so, its package.json has `"876": { "kind":
 * "sdk" }`, or it exports a client with at least one resource.
 */
export async function discoverTypescriptSdk(input: {
  root: string
  container: string
  override?: 'sdk' | 'not-sdk'
}): Promise<SdkDiscovery | null> {
  const { root, container } = input
  const manifest = await readSource(
    root,
    joinRepoPath(container, 'package.json')
  )
  if (!manifest) return null
  let pkg: PackageJson
  try {
    pkg = JSON.parse(manifest) as PackageJson
  } catch {
    return null
  }
  const packageName = pkg.name ?? container
  const warnings: string[] = []
  const empty = (classification: SdkClassification): SdkDiscovery => ({
    container,
    packageName,
    packageVersion: pkg.version ?? null,
    classification,
    entries: [],
    client: null,
    resources: [],
    types: [],
    warnings,
  })
  if (input.override === 'not-sdk')
    return empty({ sdk: false, reason: 'policy marks it not an SDK' })
  const entries = packageEntries(root, container, pkg)
  if (entries.length === 0)
    return empty({ sdk: false, reason: 'no TypeScript entry point' })
  const program = ts.createProgram({
    rootNames: entries.map((entry) => resolve(root, entry)),
    options: {
      noEmit: true,
      allowJs: false,
      skipLibCheck: true,
      strict: true,
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      resolveJsonModule: true,
      types: [],
    },
  })
  const checker = program.getTypeChecker()
  const declaredHere = (file: string) => inPackage(root, container, file)

  type Candidate = {
    name: string
    type: ts.Type
    at: ts.Node
    declaration: ts.Declaration | undefined
  }
  const clients: { name: string; resources: Candidate[] }[] = []
  const looseResources: Candidate[] = []
  for (const entry of entries) {
    const file = program.getSourceFile(resolve(root, entry))
    const moduleSymbol = file && checker.getSymbolAtLocation(file)
    if (!file || !moduleSymbol) continue
    for (const exported of checker.getExportsOfModule(moduleSymbol)) {
      const symbol =
        exported.flags & ts.SymbolFlags.Alias
          ? checker.getAliasedSymbol(exported)
          : exported
      const declaration = symbol.valueDeclaration ?? symbol.declarations?.[0]
      if (!declaration) continue
      if (!(symbol.flags & (ts.SymbolFlags.Value | ts.SymbolFlags.Class)))
        continue
      let instance: ts.Type | null = null
      if (symbol.flags & ts.SymbolFlags.Class) {
        instance = checker.getDeclaredTypeOfSymbol(symbol)
      } else {
        const valueType = checker.getTypeOfSymbolAtLocation(symbol, declaration)
        const signatures = callSignatures(checker, valueType)
        instance = signatures.length
          ? checker.getReturnTypeOfSignature(signatures[0]!)
          : valueType
      }
      if (!instance) continue
      const resources = checker
        .getPropertiesOfType(instance)
        .filter((property) => !property.getName().startsWith('_'))
        .map((property) => ({
          name: property.getName(),
          type: checker.getTypeOfSymbolAtLocation(property, declaration),
          at: declaration,
          declaration: property.valueDeclaration ?? property.declarations?.[0],
        }))
        .filter((candidate) =>
          isResourceType(checker, candidate.type, declaration, declaredHere)
        )
      if (resources.length > 0)
        clients.push({ name: exported.getName(), resources })
      else if (isResourceType(checker, instance, declaration, declaredHere))
        looseResources.push({
          name: exported
            .getName()
            .replace(/^create/, '')
            .replace(/(?:Resources?|Api|Client)$/, '')
            .replace(/^./, (c) => c.toLowerCase()),
          type: instance,
          at: declaration,
          declaration,
        })
    }
  }

  const declared = pkg['876']?.kind === 'sdk'
  const client = clients.sort(
    (a, b) => b.resources.length - a.resources.length
  )[0]
  const classification: SdkClassification =
    input.override === 'sdk'
      ? { sdk: true, reason: 'policy marks it an SDK' }
      : declared
        ? {
            sdk: true,
            reason: 'package.json declares "876": { "kind": "sdk" }',
          }
        : client
          ? {
              sdk: true,
              reason: `exports client ${client.name} with ${client.resources.length} resources`,
            }
          : { sdk: false, reason: 'exports no client with a resource' }
  if (!classification.sdk) return empty(classification)

  const resourceCandidates = (client?.resources ?? looseResources).slice(
    0,
    MAX_RESOURCES
  )
  const types = new Map<string, SdkType>()
  const collectType = (type: ts.Type, depth: number, used: Set<string>) => {
    if (types.size >= MAX_TYPES) return
    // An enum is one type, though the checker sees a union of its members.
    const enumSymbol = type.aliasSymbol ?? type.getSymbol()
    const isEnum = Boolean(enumSymbol && enumSymbol.flags & ts.SymbolFlags.Enum)
    if (!isEnum && (type.isUnion() || type.isIntersection())) {
      for (const part of type.types) collectType(part, depth, used)
      return
    }
    const reference = type as ts.TypeReference
    if (checker.isArrayType(type) || checker.isTupleType(type)) {
      for (const argument of checker.getTypeArguments(reference))
        collectType(argument, depth, used)
      return
    }
    let symbol = type.aliasSymbol ?? type.getSymbol()
    if (symbol && symbol.flags & ts.SymbolFlags.EnumMember)
      symbol = (symbol as ts.Symbol & { parent?: ts.Symbol }).parent
    const declaration = symbol?.declarations?.[0]
    if (
      !symbol ||
      !declaration ||
      !inPackage(root, container, declaration.getSourceFile().fileName)
    ) {
      if (reference.typeArguments)
        for (const argument of reference.typeArguments)
          collectType(argument, depth, used)
      return
    }
    const name = symbol.getName()
    if (name === '__type' || name === '__object') return
    used.add(name)
    if (types.has(name)) return
    const kind: SdkType['kind'] = ts.isEnumDeclaration(declaration)
      ? 'enum'
      : ts.isInterfaceDeclaration(declaration)
        ? 'interface'
        : ts.isClassDeclaration(declaration)
          ? 'class'
          : 'type'
    const entry: SdkType = {
      name,
      kind,
      source: sourceOf(root, declaration),
      properties: [],
      members: [],
    }
    types.set(name, entry)
    if (ts.isEnumDeclaration(declaration)) {
      entry.members = declaration.members
        .map((member) => member.name.getText())
        .slice(0, MAX_PROPERTIES)
      return
    }
    for (const property of checker
      .getPropertiesOfType(type)
      .slice(0, MAX_PROPERTIES)) {
      const propertyType = checker.getTypeOfSymbolAtLocation(
        property,
        declaration
      )
      entry.properties.push({
        name: property.getName(),
        type: typeText(checker, propertyType),
        required: !(property.flags & ts.SymbolFlags.Optional),
      })
      if (depth < TYPE_DEPTH) collectType(propertyType, depth + 1, new Set())
    }
  }

  const resources: SdkDiscovery['resources'] = []
  for (const resource of resourceCandidates) {
    const methods: SdkMethod[] = []
    for (const property of methodProperties(
      checker,
      resource.type,
      resource.at
    ).slice(0, MAX_METHODS)) {
      const declaration =
        property.valueDeclaration ?? property.declarations?.[0]
      const propertyType = checker.getTypeOfSymbolAtLocation(
        property,
        resource.at
      )
      const signature = callSignatures(checker, propertyType)[0]
      if (!signature) continue
      const used = new Set<string>()
      const parameters: SdkParameter[] = signature
        .getParameters()
        .map((parameter) => {
          const parameterDeclaration = parameter.valueDeclaration as
            ts.ParameterDeclaration | undefined
          const type = checker.getTypeOfSymbolAtLocation(
            parameter,
            parameterDeclaration ?? resource.at
          )
          collectType(type, 0, used)
          const optional = Boolean(
            parameterDeclaration &&
            (parameterDeclaration.questionToken ||
              parameterDeclaration.initializer ||
              parameterDeclaration.dotDotDotToken)
          )
          return {
            name: parameter.getName(),
            type: typeText(checker, type),
            required: !optional,
            default: parameterDeclaration?.initializer
              ? bound(parameterDeclaration.initializer.getText(), 200)
              : null,
          }
        })
      const returned = promisedType(
        checker,
        checker.getReturnTypeOfSignature(signature)
      )
      collectType(returned, 0, used)
      const methodName = property.getName()
      const qualified = `${resource.name}.${methodName}`
      methods.push({
        name: qualified,
        resource: resource.name,
        method: methodName,
        signature: bound(
          `${qualified}(${parameters
            .map((p) => `${p.name}${p.required ? '' : '?'}: ${p.type}`)
            .join(
              ', '
            )}): ${typeText(checker, checker.getReturnTypeOfSignature(signature))}`,
          MAX_SIGNATURE_TEXT
        ),
        parameters,
        returns: typeText(checker, returned),
        source: sourceOf(root, declaration ?? resource.at),
        request: requestOf(bodyOf(declaration)),
        types: [...used].sort(),
      })
    }
    if (methods.length)
      resources.push({
        name: resource.name,
        source: sourceOf(root, resource.declaration ?? resource.at),
        methods,
      })
  }
  if (resources.length === 0)
    warnings.push(
      `${packageName}: classified as an SDK but no resource has methods`
    )
  return {
    container,
    packageName,
    packageVersion: pkg.version ?? null,
    classification,
    entries,
    client: client?.name ?? null,
    resources,
    types: [...types.values()].sort((a, b) => a.name.localeCompare(b.name)),
    warnings,
  }
}

/** Contract entities for one SDK: the SDK, its resources, methods and types. */
export function sdkEntities(discovery: SdkDiscovery): DocsContractEntity[] {
  if (!discovery.classification.sdk) return []
  const { container } = discovery
  const adapter = TYPESCRIPT_SDK_ADAPTER
  const sdkKey = contractEntityKey('sdk', container, discovery.packageName)
  const typeKey = (name: string) => contractEntityKey('type', container, name)
  const out: DocsContractEntity[] = [
    contractEntity({
      kind: 'sdk',
      container,
      name: discovery.packageName,
      adapter,
      symbol: {
        path: discovery.entries[0] ?? joinRepoPath(container, 'package.json'),
        name: discovery.client ?? discovery.packageName,
        kind: 'package',
        language: 'typescript',
      },
      fingerprintType: 'sdk-signature',
      details: {
        package: discovery.packageName,
        version: discovery.packageVersion,
        client: discovery.client,
        entries: discovery.entries,
        classification: discovery.classification.reason,
      },
    }),
  ]
  for (const type of discovery.types)
    out.push(
      contractEntity({
        kind: 'type',
        container,
        name: type.name,
        adapter,
        symbol: {
          path: type.source,
          name: type.name,
          kind: type.kind,
          language: 'typescript',
        },
        fingerprintType: 'sdk-signature',
        parentKey: sdkKey,
        details: {
          kind: type.kind,
          properties: type.properties,
          ...(type.members.length ? { members: type.members } : {}),
        },
      })
    )
  for (const resource of discovery.resources) {
    const resourceKey = contractEntityKey(
      'sdk-resource',
      container,
      resource.name
    )
    out.push(
      contractEntity({
        kind: 'sdk-resource',
        container,
        name: resource.name,
        adapter,
        symbol: {
          path: resource.source,
          name: resource.name,
          kind: 'resource',
          language: 'typescript',
        },
        fingerprintType: 'sdk-signature',
        parentKey: sdkKey,
        details: { methods: resource.methods.map((method) => method.name) },
      })
    )
    for (const method of resource.methods)
      out.push(
        contractEntity({
          kind: 'sdk-method',
          container,
          name: method.name,
          adapter,
          symbol: {
            path: method.source,
            name: method.method,
            kind: 'method',
            language: 'typescript',
          },
          fingerprintType: 'sdk-signature',
          parentKey: resourceKey,
          relations: method.types
            .filter((name) => discovery.types.some((t) => t.name === name))
            .map((name) => ({
              type: 'uses-type' as const,
              toKey: typeKey(name),
            })),
          details: {
            signature: method.signature,
            parameters: method.parameters,
            returns: method.returns,
            ...(method.request ? { request: method.request } : {}),
          },
        })
      )
  }
  return out
}

/**
 * The `typedoc` reference snapshot, built from source by the compiler API
 * instead of TypeDoc JSON. The collector key stays `typedoc` because stored
 * generated pages name that generator.
 */
export function sdkReferenceSnapshot(discovery: SdkDiscovery): TypedocSnapshot {
  const typesByName = new Map(discovery.types.map((type) => [type.name, type]))
  return {
    package: {
      name: bound(discovery.packageName, 200),
      version: discovery.packageVersion
        ? bound(discovery.packageVersion, 200)
        : null,
    },
    resources: discovery.resources.slice(0, 200).map((resource) => {
      const counts = new Map<string, number>()
      for (const method of resource.methods)
        counts.set(method.returns, (counts.get(method.returns) ?? 0) + 1)
      const common = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
      const object = common
        ? typesByName.get(common.replace(/\[\]$/, ''))?.properties
        : undefined
      return {
        name: bound(resource.name, 200),
        importPath: bound(discovery.packageName, 500),
        object: (object ?? []).slice(0, 200).map((property) => ({
          name: bound(property.name, 200),
          type: bound(property.type, 2000) || 'unknown',
          required: property.required,
          nullable: /\bnull\b/.test(property.type),
          description: '',
        })),
        methods: resource.methods.slice(0, 100).map((method) => ({
          name: bound(method.name, 200),
          signature: method.signature,
          parameters: method.parameters.slice(0, 100).map((parameter) => ({
            name: bound(parameter.name, 200),
            type: bound(parameter.type, 2000) || 'unknown',
            required: parameter.required,
            default: parameter.default,
            description: '',
          })),
          returns: { type: method.returns || 'void', description: '' },
          source: method.source,
        })),
      }
    }),
  }
}
