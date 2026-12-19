/**
 * pnpm tsx -C react-server -C projects-source scripts/docs/build-reference-units.ts \
 *   --service <projects|storage|billing> --monorepo <dir> --out <dir>
 *
 * Writes `docs.write` unit batch files (at most 8 units each) for a service's
 * API reference, SDK reference and error reference from what discovery and
 * the source state. Nothing is invented: a field the source does not state is
 * left out, and the script prints the counts and gaps it leaves.
 */
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

import {
  sdkResultDelivery,
  type DocsWriteUnitsInput,
} from '@876/projects/contracts'

import { introUnits } from './reference-intro-units.js'

export type Json = Record<string, unknown>
export type Unit = DocsWriteUnitsInput['units'][number]
export type Source = { path: string; symbol?: string }

export type Entity = {
  key: string
  kind: string
  name: string
  container: string
  symbol: { path: string; name: string }
  parentKey?: string
  relations?: { type: string; toKey: string }[]
  details: Json
}

export type ErrorRecord = {
  code: string
  domain: string
  status: number | null
  message: string | null
  retryable: boolean | null
  source: Source
}

export type ServiceConfig = {
  id: string
  folder: string
  name: string
  apiName: string
  sdkPackage: string
  /** Container the API's endpoints live in, as monorepo discovery names it. */
  apiContainer: string
  /** Container of the SDK package. */
  sdkContainer: string
  /** Repository-relative prefix for SDK source paths found by discovery. */
  sdkPathPrefix: string
}

const SERVICES: Record<ServiceConfig['id'], ServiceConfig> = {
  projects: {
    id: 'projects',
    folder: 'PROJ',
    name: '876 Projects',
    apiName: 'Projects API',
    sdkPackage: '@876/projects',
    apiContainer: 'apps/api',
    sdkContainer: 'sdk',
    sdkPathPrefix: '',
  },
  storage: {
    id: 'storage',
    folder: 'STO',
    name: '876 Storage',
    apiName: 'Storage API',
    sdkPackage: '@876/storage',
    apiContainer: 'apps/storage-api',
    sdkContainer: 'packages/storage',
    sdkPathPrefix: 'packages/storage/',
  },
  billing: {
    id: 'billing',
    folder: 'BILL',
    name: '876 Billing',
    apiName: 'Billing API',
    sdkPackage: '@876/billing',
    apiContainer: 'apps/billing-api',
    sdkContainer: 'packages/billing',
    sdkPathPrefix: 'packages/billing/',
  },
}

/** Routers mounted under a prefix that discovery read as unmounted. */
const PROJECTS_ROUTER_MOUNTS: Record<string, string> = {
  'apps/api/src/modules/docs/docs.teamspaces.routes.ts':
    '/v1/organizations/:organizationId/docs/teamspaces',
}
/** Routers that are defined but mounted nowhere, so no request reaches them. */
const PROJECTS_UNMOUNTED = new Set([
  'apps/api/src/modules/issues/issue-drafts.routes.ts',
])

/** What each Projects auth middleware accepts (apps/api/src/http). */
const PROJECTS_AUTH: [string, string][] = [
  [
    'requireInternalKeyOrSession',
    'A signed-in session, a 876 service credential, or a worker delegation token.',
  ],
  [
    'requireInternalKeyOrCron',
    'A 876 service credential, or the scheduler secret as a Bearer token.',
  ],
  [
    'requireIntegrationClient',
    'An integration client credential for an installed integration.',
  ],
  [
    'requireInternalKey',
    'A 876 service credential, or a worker delegation token for a route its grant allows.',
  ],
]

export const counts = new Map<string, number>()
export const gaps = new Map<string, number>()
export function count(key: string, by = 1) {
  counts.set(key, (counts.get(key) ?? 0) + by)
}
export function gap(field: string) {
  gaps.set(field, (gaps.get(field) ?? 0) + 1)
}

export function clip(text: string, max: number): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  if (flat.length <= max) return flat
  const cut = flat.slice(0, max - 1)
  return `${cut.slice(0, cut.lastIndexOf(' ') > 40 ? cut.lastIndexOf(' ') : cut.length).replace(/[,;:]$/, '')}…`
}

export function firstSentence(text: string | undefined | null): string | null {
  if (!text) return null
  const flat = text.replace(/\s+/g, ' ').trim()
  const match = flat.match(/^(.+?[.!?])(\s|$)/)
  return (match ? match[1] : flat) || null
}

export function words(identifier: string): string[] {
  return identifier
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[-_]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => (/^[A-Z0-9]+$/.test(word) ? word : word.toLowerCase()))
}

const ACRONYMS = new Map(
  [
    'url',
    'id',
    'api',
    'sdk',
    'pdf',
    'csv',
    'mcp',
    'ai',
    'oauth',
    'otp',
    'sso',
    'cli',
    'pr',
    'json',
  ].map((word) => [word, word === 'oauth' ? 'OAuth' : word.toUpperCase()])
)
export function display(list: string[]): string {
  return list.map((word) => ACRONYMS.get(word) ?? word).join(' ')
}

export function singular(word: string): string {
  if (/ies$/.test(word)) return `${word.slice(0, -3)}y`
  if (/(ses|xes|zes|ches|shes)$/.test(word)) return word.slice(0, -2)
  if (/s$/.test(word) && !/ss$/.test(word)) return word.slice(0, -1)
  return word
}

export function article(noun: string): string {
  return /^[aeiou]/i.test(noun) && !/^(?:u[a-z]i|one)/i.test(noun)
    ? `an ${noun}`
    : `a ${noun}`
}

export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** "Retrieve a docs page" from a method and a path, when no summary exists. */
export function endpointTitle(method: string, path: string): string {
  const segments = path.split('/').filter(Boolean)
  const statics = segments.filter(
    (segment) =>
      !segment.startsWith(':') &&
      !segment.startsWith('{') &&
      !/^v\d+$/.test(segment)
  )
  const last = segments.at(-1) ?? ''
  const endsWithParam = last.startsWith(':') || last.startsWith('{')
  const rawNoun = statics.at(-1) ?? 'resource'
  if (/\.\w+$/.test(rawNoun))
    return `Retrieve the ${display(words(rawNoun.replace(/\.\w+$/, '')))} document`
  const noun = rawNoun
  const nounWords = words(noun)
  const plural = display(nounWords)
  const one = display([
    ...nounWords.slice(0, -1),
    singular(nounWords.at(-1) ?? noun),
  ])
  switch (method) {
    case 'GET':
      return endsWithParam ? `Retrieve ${article(one)}` : `List ${plural}`
    case 'POST':
      return endsWithParam || !/s$/.test(noun)
        ? `Run ${display(nounWords)}`
        : `Create ${article(one)}`
    case 'PUT':
      return `Replace ${endsWithParam ? article(one) : plural}`
    case 'PATCH':
      return `Update ${endsWithParam ? article(one) : plural}`
    case 'DELETE':
      return `Delete ${endsWithParam ? article(one) : plural}`
    default:
      return `Call ${plural}`
  }
}

/** "Create a resource link" from `resourceLinks.create`. */
export function methodTitle(qualified: string): string {
  const [resource = '', method = ''] = [
    qualified.split('.').slice(0, -1).join('.'),
    qualified.split('.').at(-1) ?? '',
  ]
  const verb = words(method)
  const object = words(resource.split('.').at(-1) ?? '')
  const one = display([
    ...object.slice(0, -1),
    singular(object.at(-1) ?? ''),
  ]).trim()
  if (verb.length === 1) {
    const action = verb[0]!
    if (action === 'list') return `List ${display(object)}`
    if (
      [
        'create',
        'retrieve',
        'update',
        'delete',
        'get',
        'archive',
        'restore',
        'cancel',
      ].includes(action)
    )
      return `${capitalize(action)} ${one ? article(one) : 'a record'}`
    return `${capitalize(action)} ${display(object) || 'the resource'}`
  }
  return capitalize(display(verb))
}

export function pathParams(path: string): string[] {
  return [...path.matchAll(/[:{]([A-Za-z_][\w]*)\}?/g)].map(
    (match) => match[1]!
  )
}

export function fence(language: string, body: string): string {
  return `\`\`\`${language}\n${body}\n\`\`\``
}

export function table(headers: string[], rows: string[][]): string {
  const cell = (value: string) =>
    value.replace(/\|/g, '\\|').replace(/\n/g, ' ')
  return [
    `| ${headers.join(' | ')} |`,
    `| ${headers.map(() => '---').join(' | ')} |`,
    ...rows.map((row) => `| ${row.map(cell).join(' | ')} |`),
  ].join('\n')
}

export function code(text: string): string {
  return `\`${text.replace(/`/g, "'")}\``
}

export function schemaType(schema: Json | undefined, components: Json): string {
  if (!schema) return 'unknown'
  if (typeof schema.$ref === 'string') return schema.$ref.split('/').at(-1)!
  if (Array.isArray(schema.enum))
    return schema.enum.map((v) => JSON.stringify(v)).join(' | ')
  for (const key of ['anyOf', 'oneOf']) {
    const options = schema[key]
    if (Array.isArray(options))
      return options
        .map((option) => schemaType(option as Json, components))
        .join(' | ')
  }
  if (schema.type === 'array')
    return `${schemaType(schema.items as Json | undefined, components)}[]`
  if (Array.isArray(schema.type)) return schema.type.join(' | ')
  if (typeof schema.type === 'string') return schema.type
  if (schema.properties) return 'object'
  return 'unknown'
}

/** One level of an object schema as rows, refs resolved once. */
export function schemaFields(schema: Json | undefined, components: Json) {
  let target = schema
  if (target && typeof target.$ref === 'string') {
    const name = target.$ref.split('/').at(-1)!
    target = ((components.schemas as Json | undefined)?.[name] ?? null) as
      Json | undefined
  }
  const properties = (target?.properties ?? {}) as Record<string, Json>
  const required = new Set((target?.required as string[] | undefined) ?? [])
  return Object.entries(properties).map(([name, property]) => ({
    name,
    type: schemaType(property, components),
    required: required.has(name),
    description:
      typeof property.description === 'string' ? property.description : '',
  }))
}

export function batches<T>(items: T[], size = 8): T[][] {
  const out: T[][] = []
  for (let index = 0; index < items.length; index += size)
    out.push(items.slice(index, index + size))
  return out
}

export function slug(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 50) || 'root'
  )
}

// ---------------------------------------------------------------- endpoints

export type EndpointInput = {
  key: string
  method: string
  path: string
  title: string
  summary: string
  confidence: 'observed' | 'inferred'
  auth: string | null
  params: {
    name: string
    in: string
    type: string
    required: boolean
    default: string | null
    description: string
  }[]
  requestBody: Json | null
  requestFields: ReturnType<typeof schemaFields>
  responses: Record<string, Json>
  responseRows: string[][]
  errors: string[]
  idempotency: string | null
  /** Scopes or permissions the route requires, when the source states them. */
  permissions?: string[]
  sdkMethods: string[]
  sources: Source[]
  group: string
  notes: string[]
}

export function endpointUnit(
  service: ServiceConfig,
  input: EndpointInput
): Unit {
  const fields: Json = { method: input.method, path: input.path }
  if (input.auth) fields.auth = input.auth
  else gap('endpoint.auth')
  fields.params = input.params
  if (input.requestBody) fields.requestBody = input.requestBody
  else if (input.method === 'GET' || input.method === 'DELETE')
    fields.requestBody = { none: true }
  else gap('endpoint.requestBody')
  if (Object.keys(input.responses).length) fields.responses = input.responses
  else gap('endpoint.responses')
  fields.errors = input.errors
  if (!input.errors.length) gap('endpoint.errors')
  if (input.idempotency) fields.idempotency = input.idempotency
  if (input.permissions?.length) fields.permissions = input.permissions
  else gap('endpoint.permissions')
  gap('endpoint.dataScope')
  gap('endpoint.sideEffects')
  gap('endpoint.example')

  const request = [fence('http', `${input.method} ${input.path}`)]
  if (input.auth) request.push(`Who can call it: ${input.auth}`)
  if (input.permissions?.length)
    request.push(`Permissions: ${input.permissions.map(code).join(', ')}.`)
  request.push(...input.notes)
  const sections: Unit['sections'] = [
    { heading: 'Request', markdown: request.join('\n\n') },
  ]

  const parameterParts: string[] = []
  if (input.params.length)
    parameterParts.push(
      table(
        ['Name', 'In', 'Type', 'Required', 'Description'],
        input.params.map((param) => [
          code(param.name),
          param.in,
          param.type ? code(param.type) : '',
          param.required ? 'Yes' : 'No',
          [param.description, param.default ? `Default ${param.default}.` : '']
            .filter(Boolean)
            .join(' '),
        ])
      )
    )
  if (input.requestFields.length)
    parameterParts.push(
      'Request body:',
      table(
        ['Field', 'Type', 'Required', 'Description'],
        input.requestFields.map((field) => [
          code(field.name),
          code(field.type),
          field.required ? 'Yes' : 'No',
          field.description,
        ])
      )
    )
  else if (fields.requestBody && (fields.requestBody as Json).none)
    parameterParts.push('The request has no body.')
  if (parameterParts.length)
    sections.push({
      heading: 'Parameters',
      markdown: parameterParts.join('\n\n'),
    })

  if (input.responseRows.length)
    sections.push({
      heading: 'Returns',
      markdown: table(['Status', 'Body', 'Meaning'], input.responseRows),
    })
  if (input.errors.length)
    sections.push({
      heading: 'Errors',
      markdown: input.errors.map((error) => `- ${code(error)}`).join('\n'),
    })
  if (input.idempotency)
    sections.push({ heading: 'Side effects', markdown: input.idempotency })
  if (input.sdkMethods.length)
    sections.push({
      heading: 'See also',
      markdown: input.sdkMethods
        .map((method) => `- SDK: ${code(method)}`)
        .join('\n'),
    })
  count('endpoint')
  return {
    unitKey: input.key,
    kind: 'endpoint',
    title: clip(input.title, 120),
    summary: clip(input.summary, 160),
    fields,
    sections,
    sources: input.sources,
    confidence: input.confidence,
  }
}

// ---------------------------------------------------------------- SDK

export function sdkMethodUnit(
  service: ServiceConfig,
  entity: Entity,
  key: string,
  resourceName: string,
  endpoint: string | null,
  raises: string[]
): Unit {
  const details = entity.details
  const signature =
    typeof details.signature === 'string' ? details.signature : null
  const parameters = ((details.parameters as Json[] | undefined) ?? []).map(
    (param) => ({
      name: String(param.name),
      type: String(param.type),
      required: Boolean(param.required),
      default: param.default == null ? null : String(param.default),
    })
  )
  const returns = typeof details.returns === 'string' ? details.returns : null
  const delivery = sdkResultDelivery(returns)
  const qualified = entity.name
  const fields: Json = {
    resource: resourceName,
    qualifiedName: qualified,
    parameters,
  }
  if (signature) fields.signature = signature
  else gap('sdk-method.signature')
  if (returns) fields.returns = { type: returns }
  else gap('sdk-method.returns')
  if (delivery) fields.delivery = delivery
  if (endpoint) fields.endpoint = endpoint
  else gap('sdk-method.endpoint')
  fields.errors = raises.map((codeName) => ({ code: codeName }))
  if (!raises.length) gap('sdk-method.errors')
  gap('sdk-method.examples')
  gap('sdk-method.since')

  const sections: Unit['sections'] = [
    {
      heading: 'Usage',
      markdown:
        [
          signature ? fence('ts', signature) : null,
          endpoint
            ? `Calls the ${code(endpoint.slice(`endpoint:${service.apiContainer}/`.length))} endpoint of the ${service.apiName}.`
            : null,
        ]
          .filter(Boolean)
          .join('\n\n') ||
        `Part of the ${code(resourceName)} resource of ${code(service.sdkPackage)}.`,
    },
  ]
  if (parameters.length)
    sections.push({
      heading: 'Parameters',
      markdown: table(
        ['Name', 'Type', 'Required', 'Default'],
        parameters.map((param) => [
          code(param.name),
          param.type ? code(param.type) : '',
          param.required ? 'Yes' : 'No',
          param.default ? code(param.default) : '',
        ])
      ),
    })
  if (returns)
    sections.push({
      heading: 'Returns',
      markdown: [
        `Returns ${code(returns)}.`,
        delivery === 'envelope'
          ? 'The result is a `{ data, error }` envelope: check `error` before reading `data`.'
          : delivery === 'thrown-error'
            ? 'A failure arrives as a thrown error.'
            : delivery === 'discriminated-result'
              ? 'The result is a union told apart by its status field.'
              : null,
      ]
        .filter(Boolean)
        .join(' '),
    })
  if (raises.length)
    sections.push({
      heading: 'Errors',
      markdown: raises.map((codeName) => `- ${code(codeName)}`).join('\n'),
    })
  count('sdk-method')
  return {
    unitKey: key,
    kind: 'sdk-method',
    title: clip(methodTitle(qualified), 120),
    summary: clip(
      `${methodTitle(qualified)} with ${qualified} in the ${service.name} SDK.`,
      160
    ),
    fields,
    sections,
    sources: [
      {
        path: `${service.sdkPathPrefix}${entity.symbol.path}`,
        symbol: entity.symbol.name,
      },
    ],
    confidence: 'inferred',
  }
}

export function sdkResourceUnit(
  service: ServiceConfig,
  entity: Entity,
  key: string,
  methods: string[]
): Unit {
  const name = entity.name
  count('sdk-resource')
  gap('sdk-resource.description')
  gap('sdk-resource.object')
  return {
    unitKey: key,
    kind: 'sdk-resource',
    title: capitalize(display(words(name))),
    summary: clip(
      `The ${name} resource of the ${service.name} SDK, with ${methods.length} method${methods.length === 1 ? '' : 's'}.`,
      160
    ),
    fields: { name, package: service.sdkPackage, methods, events: [] },
    sections: [
      {
        heading: 'Overview',
        markdown: `${code(name)} is a resource of ${code(service.sdkPackage)}. Call its methods on the client as ${code(`client.${name}.<method>`)}.`,
      },
      {
        heading: 'Methods',
        markdown: methods.length
          ? methods.map((method) => `- ${code(method)}`).join('\n')
          : 'The resource has no methods.',
      },
    ],
    sources: [
      {
        path: `${service.sdkPathPrefix}${entity.symbol.path}`,
        symbol: entity.symbol.name,
      },
    ],
    confidence: 'observed',
  }
}

// ---------------------------------------------------------------- errors

/** "File not found" from `storage/file-not-found`; the code stays in fields. */
export function errorTitle(codeName: string): string {
  const [domain = '', ...rest] = codeName.split('/')
  const tail = words(rest.join(' ') || domain)
  const title = capitalize(display(tail))
  return tail.length === 1 && rest.length
    ? `${title} in ${display(words(domain))}`
    : title
}

/** The most endpoints an error page lists by name. */
const THROWN_BY_LIMIT = 40

export function errorUnit(
  service: ServiceConfig,
  record: ErrorRecord,
  allThrownBy: string[]
): Unit {
  const thrownBy = allThrownBy.slice(0, THROWN_BY_LIMIT)
  const more = allThrownBy.length - thrownBy.length
  if (more > 0) count('error.thrown-by-cut')
  const fields: Json = { code: record.code, namespace: record.domain, thrownBy }
  if (record.status !== null) fields.status = record.status
  else gap('error.status')
  if (record.message) fields.meaning = record.message
  else gap('error.meaning')
  if (record.retryable !== null) fields.retryable = record.retryable
  else gap('error.retryable')
  if (thrownBy.length)
    fields.causes = thrownBy.map((endpoint) => `Returned by ${endpoint}.`)
  else gap('error.causes')
  gap('error.resolution')
  const sections: Unit['sections'] = [
    {
      heading: 'Meaning',
      markdown: [
        `${code(record.code)}${record.status !== null ? ` · HTTP ${record.status}` : ''}`,
        record.message ?? '',
      ]
        .filter(Boolean)
        .join('\n\n'),
    },
  ]
  if (thrownBy.length)
    sections.push({
      heading: 'Causes',
      markdown: [
        more > 0
          ? `${allThrownBy.length} endpoints return it, among them:`
          : 'These endpoints return it:',
        ...thrownBy.map((endpoint) => `- ${code(endpoint)}`),
      ].join('\n'),
    })
  if (record.retryable !== null)
    sections.push({
      heading: 'Retry behavior',
      markdown: record.retryable
        ? 'The error registry marks this code as retryable: the same request can succeed later.'
        : 'The error registry marks this code as not retryable: the same request fails the same way until something changes.',
    })
  count('error')
  return {
    unitKey: `error:${service.id === 'projects' ? 'apps/api' : service.apiContainer}/${record.code}`,
    kind: 'error',
    title: errorTitle(record.code),
    summary: clip(
      record.message ?? `The ${record.code} error of the ${service.apiName}.`,
      160
    ),
    fields,
    sections,
    sources: [record.source],
    confidence: 'observed',
  }
}

// ---------------------------------------------------------------- loaders

export async function json(path: string): Promise<Json> {
  return JSON.parse(await readFile(path, 'utf8')) as Json
}

export function entitiesOf(discovery: Json): Entity[] {
  return discovery.entities as Entity[]
}

export function rekey(key: string, container: string): string {
  // `kind:./name` from a package-rooted run becomes `kind:<container>/name`.
  return key.replace(/^([\w-]+):\.\//, `$1:${container}/`)
}

async function storageErrors(monorepo: string): Promise<ErrorRecord[]> {
  const path = 'apps/storage-api/core/errors.py'
  const text = await readFile(join(monorepo, path), 'utf8')
  const records: ErrorRecord[] = []
  const pattern =
    /"([a-z0-9-]+\/[a-z0-9-]+)":\s*ErrorDefinition\(\s*code="[^"]+",\s*message=((?:"[^"]*"\s*)+),\s*http_status=status\.HTTP_(\d{3})/g
  for (const match of text.matchAll(pattern)) {
    const message = [...match[2]!.matchAll(/"([^"]*)"/g)]
      .map((part) => part[1])
      .join('')
    records.push({
      code: match[1]!,
      domain: match[1]!.split('/')[0]!,
      status: Number(match[3]),
      message,
      retryable: null,
      source: { path, symbol: match[1]! },
    })
  }
  return records
}

const SHARED_DOMAINS = new Set(['auth', 'validation', 'request', 'error'])

async function billingErrors(
  monorepo: string,
  coreErrors: Entity[]
): Promise<ErrorRecord[]> {
  const { execFileSync } = await import('node:child_process')
  const listing = execFileSync(
    'git',
    [
      '-C',
      monorepo,
      'grep',
      '-n',
      '-E',
      "appError\\(\\s*'[a-z0-9-]+/[a-z0-9-]+'",
      '--',
      'apps/billing-api/src',
    ],
    { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }
  )
  const registry = new Map(
    coreErrors.map((entity) => [String(entity.details.code), entity])
  )
  const found = new Map<string, ErrorRecord>()
  for (const line of listing.split('\n')) {
    const match = line.match(
      /^([^:]+):(\d+):.*appError\(\s*'([a-z0-9-]+\/[a-z0-9-]+)'(.*)$/
    )
    if (!match) continue
    const [, file, , codeName, rest] = match
    if (/\.test\.ts$|__tests__/.test(file!)) continue
    const domain = codeName!.split('/')[0]!
    if (SHARED_DOMAINS.has(domain) || found.has(codeName!)) continue
    const registered = registry.get(codeName!)
    const message =
      registered?.details.message ??
      rest!.match(/message:\s*'([^']+)'/)?.[1] ??
      null
    const status =
      registered?.details.status ??
      Number(rest!.match(/httpStatus:\s*(\d{3})/)?.[1] ?? NaN)
    found.set(codeName!, {
      code: codeName!,
      domain,
      status:
        typeof status === 'number' && !Number.isNaN(status) ? status : null,
      message: typeof message === 'string' ? message : null,
      retryable:
        typeof registered?.details.retryable === 'boolean'
          ? (registered.details.retryable as boolean)
          : null,
      source: registered
        ? {
            path: `packages/core/${registered.symbol.path}`.replace(
              'packages/core/packages/core/',
              'packages/core/'
            ),
            symbol: codeName!,
          }
        : { path: file!, symbol: codeName! },
    })
  }
  return [...found.values()].sort((a, b) => a.code.localeCompare(b.code))
}

// ---------------------------------------------------------------- services

export function openApiEndpoints(
  service: ServiceConfig,
  openapi: Json,
  sourcePath: string,
  methodsByEndpoint: Map<string, string[]>
): EndpointInput[] {
  const components = (openapi.components ?? {}) as Json
  const schemes = (components.securitySchemes ?? {}) as Record<string, Json>
  const out: EndpointInput[] = []
  for (const [path, operations] of Object.entries(
    openapi.paths as Record<string, Record<string, Json>>
  )) {
    for (const [lower, operation] of Object.entries(operations)) {
      if (!['get', 'post', 'put', 'patch', 'delete'].includes(lower)) continue
      const method = lower.toUpperCase()
      const key = `endpoint:${service.apiContainer}/${method} ${path}`
      const params = ((operation.parameters as Json[] | undefined) ?? []).map(
        (param) => {
          const schema = (param.schema ?? {}) as Json
          return {
            name: String(param.name),
            in: String(param.in),
            type: schemaType(schema, components),
            required: Boolean(param.required),
            default:
              schema.default === undefined
                ? null
                : JSON.stringify(schema.default),
            description: String(param.description ?? schema.description ?? ''),
          }
        }
      )
      const bodySchema = (
        (operation.requestBody as Json | undefined)?.content as Json | undefined
      )?.['application/json'] as Json | undefined
      const responses: Record<string, Json> = {}
      const responseRows: string[][] = []
      for (const [status, response] of Object.entries(
        (operation.responses ?? {}) as Record<string, Json>
      )) {
        const schema = (
          (response.content as Json | undefined)?.['application/json'] as
            Json | undefined
        )?.schema as Json | undefined
        responses[status] = schema ?? {}
        responseRows.push([
          status,
          schema ? code(schemaType(schema, components)) : '',
          String(response.description ?? ''),
        ])
      }
      const security = (
        (operation.security as Json[] | undefined) ?? []
      ).flatMap((entry) => Object.keys(entry))
      const auth =
        typeof operation['x-auth'] === 'string'
          ? (operation['x-auth'] as string)
          : security.length
            ? security
                .map((name) => {
                  const scheme = schemes[name] ?? {}
                  return scheme.type === 'apiKey'
                    ? `The ${code(String(scheme.name))} header`
                    : String(scheme.description ?? name)
                })
                .join(', or ')
            : null
      const idempotent = params.some(
        (param) => param.name.toLowerCase() === 'idempotency-key'
      )
      const xSource = operation['x-source'] as Json | undefined
      const errorCodes =
        (operation['x-error-codes'] as string[] | undefined) ?? []
      const title =
        typeof operation.summary === 'string'
          ? operation.summary
          : endpointTitle(method, path)
      out.push({
        key,
        method,
        path,
        title,
        summary:
          firstSentence(operation.description as string | undefined) ??
          `${title} through the ${service.apiName}.`,
        confidence:
          typeof operation.summary === 'string' ? 'observed' : 'inferred',
        auth,
        params,
        requestBody: bodySchema?.schema ? (bodySchema.schema as Json) : null,
        requestFields: bodySchema?.schema
          ? schemaFields(bodySchema.schema as Json, components)
          : [],
        responses,
        responseRows,
        errors: errorCodes,
        idempotency: idempotent
          ? 'Send an Idempotency-Key header: a retry with the same key and body returns the first result instead of repeating the change.'
          : null,
        sdkMethods: methodsByEndpoint.get(key) ?? [],
        sources: [
          xSource
            ? { path: String(xSource.path), symbol: String(xSource.symbol) }
            : {
                path: sourcePath,
                symbol: String(operation.operationId ?? `${method} ${path}`),
              },
        ],
        group: String(
          ((operation.tags as string[] | undefined) ?? [])[0] ??
            path.split('/').filter(Boolean)[0] ??
            'root'
        ),
        notes: [],
      })
    }
  }
  return out
}

export function projectsEndpoints(
  entities: Entity[],
  methodsByEndpoint: Map<string, string[]>
): EndpointInput[] {
  const out: EndpointInput[] = []
  for (const entity of entities) {
    if (entity.kind !== 'api-endpoint' || entity.container !== 'apps/api')
      continue
    if (PROJECTS_UNMOUNTED.has(entity.symbol.path)) {
      count('skipped.unmounted-endpoint')
      continue
    }
    const details = entity.details
    const method = String(details.method)
    const mount = PROJECTS_ROUTER_MOUNTS[entity.symbol.path] ?? ''
    const relative = String(details.path)
    const path = mount
      ? `${mount}${relative === '/' ? '' : relative}`
      : relative
    const key = mount ? `endpoint:apps/api/${method} ${path}` : entity.key
    const middleware = (details.middleware as string[] | undefined) ?? []
    const auth =
      PROJECTS_AUTH.find(([name]) => middleware.includes(name))?.[1] ?? null
    const raises = (entity.relations ?? [])
      .filter((relation) => relation.type === 'raises')
      .map((relation) => relation.toKey.replace(/^error:apps\/api\//, ''))
    const title = endpointTitle(method, path)
    out.push({
      key,
      method,
      path,
      title,
      summary: `${title} through the Projects API.`,
      confidence: 'inferred',
      auth,
      params: pathParams(path).map((name) => ({
        name,
        in: 'path',
        type: 'string',
        required: true,
        default: null,
        description: '',
      })),
      requestBody: null,
      requestFields: [],
      responses: {},
      responseRows: [],
      errors: [...new Set(raises)].sort(),
      idempotency: null,
      sdkMethods: methodsByEndpoint.get(key) ?? [],
      sources: [{ path: entity.symbol.path, symbol: `${method} ${relative}` }],
      group: String(details.resource ?? 'root'),
      notes: [
        'Responses use the Projects envelope: `{ "data": …, "error": null }` on success and `{ "data": null, "error": { "code", "message" } }` on failure.',
      ],
    })
  }
  return out
}

// ---------------------------------------------------------------- main

async function main() {
  const args = process.argv.slice(2)
  const flag = (name: string) => {
    const index = args.indexOf(name)
    return index >= 0 ? args[index + 1] : undefined
  }
  const id = flag('--service') as ServiceConfig['id'] | undefined
  const monorepo = resolve(flag('--monorepo') ?? '../876')
  const outRoot = resolve(
    flag('--out') ?? 'plans/documentation-publications/docs-units'
  )
  if (!id || !SERVICES[id])
    throw new Error('Pass --service projects|storage|billing.')
  const service = SERVICES[id]
  const discoveryDir = resolve('plans/documentation-publications/discovery')
  const discovery = await json(join(discoveryDir, `${id}.json`))
  const entities = entitiesOf(discovery).map((entity) =>
    id === 'projects'
      ? entity
      : {
          ...entity,
          key: rekey(
            entity.key,
            entity.kind === 'api-endpoint'
              ? service.apiContainer
              : service.sdkContainer
          ),
          parentKey: entity.parentKey
            ? rekey(entity.parentKey, service.sdkContainer)
            : undefined,
        }
  )

  // SDK methods and the endpoint each implements.
  const methods = entities.filter(
    (entity) =>
      entity.kind === 'sdk-method' &&
      entity.container === (id === 'projects' ? 'sdk' : '.')
  )
  const implementsOf = new Map<string, string>()
  const methodsByEndpoint = new Map<string, string[]>()
  for (const method of methods) {
    const target = (method.relations ?? []).find(
      (relation) => relation.type === 'implements'
    )?.toKey
    if (!target) continue
    implementsOf.set(method.key, target)
    methodsByEndpoint.set(target, [
      ...(methodsByEndpoint.get(target) ?? []),
      method.name,
    ])
  }

  let endpoints: EndpointInput[]
  if (id === 'projects')
    endpoints = projectsEndpoints(entities, methodsByEndpoint)
  else if (id === 'storage')
    endpoints = openApiEndpoints(
      service,
      await json(join(discoveryDir, 'storage-openapi.json')),
      'apps/storage-api/main.py',
      methodsByEndpoint
    )
  else
    endpoints = openApiEndpoints(
      service,
      await json(join(monorepo, 'apps/billing-api/contracts/v1/openapi.json')),
      'apps/billing-api/contracts/v1/openapi.json',
      methodsByEndpoint
    )

  // Errors.
  let errors: ErrorRecord[]
  if (id === 'projects')
    errors = entities
      .filter(
        (entity) =>
          entity.kind === 'error' &&
          (entity.container === 'apps/api' || entity.container === 'cli')
      )
      .map((entity) => ({
        code: String(entity.details.code),
        domain: String(entity.details.domain),
        status:
          typeof entity.details.status === 'number'
            ? (entity.details.status as number)
            : null,
        message:
          typeof entity.details.message === 'string'
            ? (entity.details.message as string)
            : null,
        retryable:
          typeof entity.details.retryable === 'boolean'
            ? (entity.details.retryable as boolean)
            : null,
        source: { path: entity.symbol.path, symbol: entity.symbol.name },
      }))
  else if (id === 'storage') errors = await storageErrors(monorepo)
  else {
    const { runDiscovery } = await import('../../mcp/src/discovery/index.js')
    const core = await runDiscovery({
      directory: join(monorepo, 'packages/core'),
      adapters: ['errors'],
    })
    errors = await billingErrors(monorepo, core.entities as unknown as Entity[])
  }
  const thrownBy = new Map<string, string[]>()
  for (const endpoint of endpoints)
    for (const codeName of endpoint.errors)
      thrownBy.set(codeName, [
        ...(thrownBy.get(codeName) ?? []),
        `${endpoint.method} ${endpoint.path}`,
      ])

  // Units grouped into files.
  const folder = join(outRoot, service.folder)
  await rm(folder, { recursive: true, force: true })
  await mkdir(folder, { recursive: true })
  let fileNumber = 0
  const prefix =
    service.id === 'projects'
      ? 'proj'
      : service.id === 'storage'
        ? 'sto'
        : 'bill'
  const written: string[] = []
  const emit = async (topic: string, units: Unit[]) => {
    for (const [index, chunk] of batches(units).entries()) {
      fileNumber += 1
      const name = `${String(fileNumber).padStart(3, '0')}-${topic}${units.length > 8 ? `-${index + 1}` : ''}`
      const batch: DocsWriteUnitsInput = {
        batchId: `docs-${prefix}-${name.slice(4)}`,
        units: chunk,
      }
      await writeFile(
        join(folder, `${name}.json`),
        `${JSON.stringify(batch, null, 2)}\n`
      )
      written.push(name)
    }
  }

  const extra = introUnits(id as 'projects' | 'storage' | 'billing')
  await emit('introduction', extra.intro)
  count('introduction', extra.intro.length)
  if (extra.features.length) {
    await emit('docs-module-features', extra.features)
    count('feature', extra.features.length)
  }

  const byGroup = new Map<string, EndpointInput[]>()
  for (const endpoint of endpoints.sort(
    (a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method)
  ))
    byGroup.set(endpoint.group, [
      ...(byGroup.get(endpoint.group) ?? []),
      endpoint,
    ])
  const seenEndpointKeys = new Set<string>()
  for (const [group, list] of [...byGroup.entries()].sort(([a], [b]) =>
    a.localeCompare(b)
  )) {
    const units = list
      .filter(
        (endpoint) =>
          !seenEndpointKeys.has(endpoint.key) &&
          seenEndpointKeys.add(endpoint.key)
      )
      .map((endpoint) => endpointUnit(service, endpoint))
    if (units.length) await emit(`api-${slug(group)}`, units)
  }

  const resources = entities.filter(
    (entity) =>
      entity.kind === 'sdk-resource' &&
      entity.container === (id === 'projects' ? 'sdk' : '.')
  )
  const methodsByResource = new Map<string, Entity[]>()
  for (const method of methods)
    if (method.parentKey)
      methodsByResource.set(method.parentKey, [
        ...(methodsByResource.get(method.parentKey) ?? []),
        method,
      ])
  for (const resource of resources.sort((a, b) =>
    a.name.localeCompare(b.name)
  )) {
    const own = methodsByResource.get(resource.key) ?? []
    const units = [
      sdkResourceUnit(
        service,
        resource,
        resource.key,
        own.map((method) => method.name)
      ),
      ...own.map((method) => {
        const endpointKey = implementsOf.get(method.key) ?? null
        const raises = (method.relations ?? [])
          .filter((relation) => relation.type === 'raises')
          .map((relation) =>
            relation.toKey
              .replace(/^error:[^/]+\/(?:api\/)?/, '')
              .replace(/^apps\/api\//, '')
          )
        return sdkMethodUnit(
          service,
          method,
          method.key,
          resource.name,
          endpointKey,
          raises
        )
      }),
    ]
    await emit(`sdk-${slug(resource.name)}`, units)
  }
  const orphanMethods = methods.filter(
    (method) =>
      !method.parentKey ||
      !resources.some((resource) => resource.key === method.parentKey)
  )
  if (orphanMethods.length)
    count('skipped.method-without-resource', orphanMethods.length)

  const errorsByDomain = new Map<string, ErrorRecord[]>()
  const seenCodes = new Set<string>()
  for (const record of errors.sort((a, b) => a.code.localeCompare(b.code))) {
    if (seenCodes.has(record.code)) continue
    seenCodes.add(record.code)
    errorsByDomain.set(record.domain, [
      ...(errorsByDomain.get(record.domain) ?? []),
      record,
    ])
  }
  for (const [domain, list] of errorsByDomain)
    await emit(
      `errors-${slug(domain)}`,
      list.map((record) =>
        errorUnit(service, record, thrownBy.get(record.code) ?? [])
      )
    )

  const summary = {
    service: id,
    discovered: {
      endpoints: entities.filter(
        (entity) =>
          entity.kind === 'api-endpoint' &&
          (id !== 'projects' || entity.container === 'apps/api')
      ).length,
      nextjsRoutes: entities.filter(
        (entity) =>
          entity.kind === 'api-endpoint' &&
          entity.container === '.' &&
          id === 'projects'
      ).length,
      sdkResources: resources.length,
      sdkMethods: methods.length,
      types: entities.filter((entity) => entity.kind === 'type').length,
      errors: errors.length,
    },
    written: Object.fromEntries(counts),
    gaps: Object.fromEntries(
      [...gaps.entries()].sort(([a], [b]) => a.localeCompare(b))
    ),
    files: written.length,
  }
  await writeFile(
    join(discoveryDir, `${id}-units-summary.json`),
    `${JSON.stringify(summary, null, 2)}\n`
  )
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`)
}

if (
  process.argv[1] &&
  /build-reference-units\.[cm]?[jt]s$/.test(process.argv[1])
)
  main().catch((error: unknown) => {
    process.stderr.write(
      `${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`
    )
    process.exitCode = 1
  })
