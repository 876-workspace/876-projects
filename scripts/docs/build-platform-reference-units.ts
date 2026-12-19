/**
 * pnpm tsx -C react-server -C projects-source scripts/docs/build-platform-reference-units.ts \
 *   --service <core|work|crm|invoice> --monorepo <dir> [--out <dir>]
 *
 * Phase 15: the Core, Work, CRM and Invoice references as `docs.write` unit
 * batches, with the page builders of `build-reference-units.ts`. Endpoints
 * come from the routes each API declares (Core and Work), from discovery
 * (CRM) or from Invoice's resource operations manifest; SDK pages from
 * discovery of each SDK package; error pages from the error registry each
 * service raises. Fields the source does not state stay empty and are
 * counted.
 */
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

import type { DocsWriteUnitsInput } from '@876/projects/contracts'

import {
  batches,
  code,
  count,
  counts,
  endpointTitle,
  endpointUnit,
  entitiesOf,
  errorUnit,
  firstSentence,
  gaps,
  json,
  pathParams,
  rekey,
  sdkMethodUnit,
  sdkResourceUnit,
  slug,
  type EndpointInput,
  type Entity,
  type ErrorRecord,
  type ServiceConfig,
  type Unit,
} from './build-reference-units.js'

type Json = Record<string, unknown>

type SdkSet = {
  discovery: string
  container: string
  pathPrefix: string
  packageName: string
  label: string
}

type PlatformService = ServiceConfig & {
  prefix: string
  sdks: SdkSet[]
  /** Error domains this service owns in the shared registry. */
  errorDomains?: (domain: string) => boolean
}

/** Registry domains owned by services other than Core, or by frozen apps. */
const NOT_CORE = new Set([
  'billing',
  'crm',
  'work',
  'time',
  'hr',
  'storage',
  'accounting',
  'chart-accounts',
  'expenses',
  'reports',
  'payment',
  'refund',
  'subscription',
  'currency',
  'customer',
  'customers',
  'employee',
  'department',
  'position',
  'branch',
  'package',
  'package-category',
  'product',
])

const SERVICES: Record<string, PlatformService> = {
  core: {
    id: 'core',
    folder: 'CORE',
    prefix: 'core',
    name: '876 Core',
    apiName: 'Core API',
    sdkPackage: '@876/core',
    apiContainer: 'apps/api',
    sdkContainer: 'packages/core',
    sdkPathPrefix: 'packages/core/',
    sdks: [
      {
        discovery: 'core-sdk.json',
        container: 'packages/core',
        pathPrefix: 'packages/core/',
        packageName: '@876/core',
        label: '876 Core platform',
      },
      {
        discovery: 'core-account-sdk.json',
        container: 'packages/account',
        pathPrefix: 'packages/account/',
        packageName: '@876/account',
        label: '876 Core account',
      },
    ],
    errorDomains: (domain) => !NOT_CORE.has(domain),
  },
  work: {
    id: 'work',
    folder: 'WORK',
    prefix: 'work',
    name: '876 Work',
    apiName: 'Work API',
    sdkPackage: '@876/work',
    apiContainer: 'apps/work-api',
    sdkContainer: 'packages/work',
    sdkPathPrefix: 'packages/work/',
    sdks: [
      {
        discovery: 'work-sdk.json',
        container: 'packages/work',
        pathPrefix: 'packages/work/',
        packageName: '@876/work',
        label: '876 Work',
      },
    ],
    errorDomains: (domain) => domain === 'work',
  },
  crm: {
    id: 'crm',
    folder: 'CRM',
    prefix: 'crm',
    name: '876 CRM',
    apiName: 'CRM API',
    sdkPackage: '@876/crm',
    apiContainer: 'apps/crm-api',
    sdkContainer: 'packages/crm',
    sdkPathPrefix: 'packages/crm/',
    sdks: [
      {
        discovery: 'crm-sdk.json',
        container: 'packages/crm',
        pathPrefix: 'packages/crm/',
        packageName: '@876/crm',
        label: '876 CRM',
      },
    ],
    errorDomains: (domain) => domain === 'crm',
  },
  invoice: {
    id: 'invoice',
    folder: 'INV',
    prefix: 'inv',
    name: '876 Invoice',
    apiName: 'Invoice API',
    sdkPackage: '@876/invoice',
    apiContainer: 'apps/invoice',
    sdkContainer: 'packages/invoice',
    sdkPathPrefix: 'packages/invoice/',
    sdks: [
      {
        discovery: 'invoice-sdk.json',
        container: 'packages/invoice',
        pathPrefix: 'packages/invoice/',
        packageName: '@876/invoice',
        label: '876 Invoice',
      },
    ],
  },
}

// ------------------------------------------------------------- endpoints

const CORE_TIERS: Record<string, string> = {
  public: 'No credential: the route is public.',
  apiKey: 'A scoped secret key in the `X-876-API-Key` header.',
  session:
    'A scoped secret key in `X-876-API-Key`, or an OAuth access token for a user session as a Bearer token.',
  admin:
    "A scoped secret key in `X-876-API-Key` whose grant includes the route's scope.",
  scheduler: 'The scheduler secret as a Bearer token.',
}

function workAuth(security: Json): string | null {
  if (security.tier === 'operator')
    return 'An operator credential from an internal 876 service.'
  if (security.tier === 'scheduler') return "The scheduler's secret."
  if (security.tier === 'integration' && typeof security.scope === 'string') {
    const permissions =
      (security.sessionPermissions as string[] | undefined) ?? []
    return `A credential with the ${code(security.scope)} scope for the organization${permissions.length ? `; a signed-in member also needs ${permissions.map(code).join(' or ')}` : ''}.`
  }
  return null
}

function apiRouterEndpoints(
  service: PlatformService,
  document: Json
): EndpointInput[] {
  const out: EndpointInput[] = []
  for (const [path, operations] of Object.entries(
    document.paths as Record<string, Record<string, Json>>
  )) {
    for (const [lower, operation] of Object.entries(operations)) {
      const method = lower.toUpperCase()
      const security = (operation['x-security'] ?? {}) as Json
      const auth =
        service.id === 'core'
          ? (CORE_TIERS[String(security.tier)] ?? null)
          : workAuth(security)
      const permissions = [
        ...(typeof operation['x-scope'] === 'string'
          ? [operation['x-scope'] as string]
          : []),
        ...(typeof security.scope === 'string' ? [security.scope] : []),
        ...((security.sessionPermissions as string[] | undefined) ?? []),
      ]
      const schemas = (operation['x-request-schemas'] ?? {}) as Record<
        string,
        string
      >
      const responses: Record<string, Json> = {}
      const responseRows: string[][] = []
      for (const [status, response] of Object.entries(
        (operation.responses ?? {}) as Record<string, Json>
      )) {
        responses[status] = response['x-schema']
          ? { 'x-schema': response['x-schema'] }
          : {}
        responseRows.push([
          status,
          typeof response['x-schema'] === 'string'
            ? code(response['x-schema'] as string)
            : '',
          String(response.description ?? ''),
        ])
      }
      const title =
        typeof operation.summary === 'string'
          ? operation.summary
          : endpointTitle(method, path)
      const notes: string[] = []
      if (schemas.query)
        notes.push(`The query is validated by ${code(schemas.query)}.`)
      const source = operation['x-source'] as Json
      out.push({
        key: `endpoint:${service.apiContainer}/${method} ${path}`,
        method,
        path,
        title,
        summary:
          firstSentence(operation.description as string | undefined) ??
          `${title} through the ${service.apiName}.`,
        confidence:
          typeof operation.summary === 'string' ? 'observed' : 'inferred',
        auth,
        params: pathParams(path).map((name) => ({
          name,
          in: 'path',
          type: 'string',
          required: true,
          default: null,
          description: '',
        })),
        requestBody: schemas.body ? { 'x-schema': schemas.body } : null,
        requestFields: [],
        responses,
        responseRows,
        errors: [],
        idempotency: null,
        permissions: [...new Set(permissions)],
        sdkMethods: [],
        sources: [
          {
            path: String(source.path),
            symbol: String(operation.operationId ?? `${method} ${path}`),
          },
        ],
        group: String(
          ((operation.tags as string[] | undefined) ?? [])[0] ??
            path.split('/').filter(Boolean)[
              path.startsWith('/v1/organizations/') ? 3 : 0
            ] ??
            'root'
        ),
        notes: [
          ...(schemas.body
            ? [`The request body is validated by ${code(schemas.body)}.`]
            : []),
          ...notes,
        ],
      })
    }
  }
  return out
}

const CRM_AUTH: [string, string, string][] = [
  [
    'requireInternalOrServiceApp',
    'A scoped service token with `crm.platform.manage`, or a `crm.service.use` token from an allowed first-party service app.',
    'crm.platform.manage | crm.service.use',
  ],
  [
    'requireSupportService',
    'A scoped service token with `crm.support.use`.',
    'crm.support.use',
  ],
  [
    'requireServiceApp',
    'A scoped service token with `crm.service.use` from an allowed first-party service app.',
    'crm.service.use',
  ],
  [
    'requireInternal',
    'A scoped service token with `crm.platform.manage`.',
    'crm.platform.manage',
  ],
  ['requireScheduler', 'The CRM scheduler secret as a Bearer token.', ''],
]

function crmEndpoints(
  service: PlatformService,
  entities: Entity[]
): EndpointInput[] {
  const out: EndpointInput[] = []
  for (const entity of entities) {
    if (entity.kind !== 'api-endpoint') continue
    const details = entity.details
    const method = String(details.method)
    const path = String(details.path)
    const middleware = (details.middleware as string[] | undefined) ?? []
    const tier = CRM_AUTH.find(([name]) => middleware.includes(name))
    const title = endpointTitle(method, path)
    out.push({
      key: `endpoint:${service.apiContainer}/${method} ${path}`,
      method,
      path,
      title,
      summary: `${title} through the ${service.apiName}.`,
      confidence: 'inferred',
      auth: tier?.[1] ?? null,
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
      errors: [],
      idempotency: null,
      sdkMethods: [],
      sources: [
        {
          path: `apps/crm-api/${entity.symbol.path}`,
          symbol: `${method} ${path}`,
        },
      ],
      group: String(details.resource ?? 'root'),
      notes: [
        'Responses use the envelope `{ "data": …, "error": null }`; a failure returns `{ "data": null, "error": { "code", "message" } }`.',
      ],
      permissions: tier?.[2] ? tier[2].split(' | ') : [],
    })
  }
  return out
}

function invoiceEndpoints(
  service: PlatformService,
  manifest: Json
): EndpointInput[] {
  const out: EndpointInput[] = []
  const seen = new Set<string>()
  for (const operation of manifest.operations as Json[]) {
    const http = (operation.http ?? {}) as Json
    const method = String(http.method ?? '').toUpperCase()
    const path = String(http.path ?? '')
    if (!method || !path) continue
    const key = `endpoint:${service.apiContainer}/${method} ${path}`
    if (seen.has(key)) {
      count('skipped.duplicate-operation')
      continue
    }
    seen.add(key)
    const surfaces = (operation.surfaces ?? {}) as Record<string, Json>
    const serviceSurface = surfaces.service ?? {}
    const sdkSurface = surfaces.capabilitySdk ?? {}
    const permissions =
      (serviceSurface.permission as string[] | undefined) ?? []
    const collection = (operation.collection ?? null) as Json | null
    const resource = String(operation.resource ?? 'root')
    const verb = String(operation.operation ?? '')
    const title = endpointTitle(method, path)
    const notes = [
      `Resource ${code(resource)}, operation ${code(verb)}, served by ${code(String(operation.ownerService ?? 'unknown'))}.`,
    ]
    if (collection && typeof collection.pagination === 'string')
      notes.push(`Pagination: ${collection.pagination}.`)
    const params = pathParams(path).map((name) => ({
      name,
      in: 'path',
      type: 'string',
      required: true,
      default: null as string | null,
      description: '',
    }))
    const limit = (collection?.limit ?? null) as Json | null
    for (const field of (collection?.queryFields as unknown[] | undefined) ??
      [])
      if (typeof field === 'string')
        params.push({
          name: field,
          in: 'query',
          type: '',
          required: false,
          default: null,
          description:
            field === 'limit' &&
            limit &&
            typeof limit.min === 'number' &&
            typeof limit.max === 'number'
              ? `Page size, from ${limit.min} to ${limit.max}.`
              : field === 'q' &&
                  Array.isArray(collection?.searchableFields) &&
                  (collection!.searchableFields as unknown[]).length
                ? `Searches ${(collection!.searchableFields as string[]).join(', ')}.`
                : '',
        })
    const evidence = [
      ...((serviceSurface.evidence as string[] | undefined) ?? []),
      ...((collection?.evidence as string[] | undefined) ?? []),
    ]
    out.push({
      key,
      method,
      path,
      title,
      summary: `${title} through the Invoice app's ${resource} operations.`,
      confidence: 'inferred',
      auth: "A signed-in Invoice session with the operation's permissions.",
      params,
      requestBody: null,
      requestFields: [],
      responses: {},
      responseRows: [],
      errors: [],
      idempotency: null,
      permissions,
      sdkMethods:
        typeof sdkSurface.methodName === 'string'
          ? [sdkSurface.methodName as string]
          : [],
      sources: [
        {
          path: 'apps/invoice/src/lib/api/resource-operations.json',
          symbol: `${resource}.${verb}`,
        },
        ...evidence
          .slice(0, 3)
          .map((entry) => ({ path: entry.replace(/:\d+$/, '') })),
      ],
      group: resource,
      notes,
    })
  }
  return out
}

// ------------------------------------------------------------- errors

async function registryErrors(
  monorepo: string,
  include: (domain: string) => boolean
): Promise<ErrorRecord[]> {
  const { runDiscovery } = await import('../../mcp/src/discovery/index.js')
  const core = await runDiscovery({
    directory: join(monorepo, 'packages/core'),
    adapters: ['errors'],
  })
  return (core.entities as unknown as Entity[])
    .filter(
      (entity) =>
        entity.kind === 'error' && include(String(entity.details.domain))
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
      source: {
        path: `packages/core/${entity.symbol.path}`,
        symbol: entity.symbol.name,
      },
    }))
}

/** `invoice/*` codes the Invoice app's server routes return, with their messages. */
function invoiceErrors(monorepo: string): ErrorRecord[] {
  const listing = execFileSync(
    'git',
    [
      '-C',
      monorepo,
      'grep',
      '-n',
      '-A3',
      '-E',
      "code: 'invoice/[a-z0-9-]+'",
      '--',
      'apps/invoice/src/app/api',
      'apps/invoice/src/lib',
    ],
    { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }
  )
  const found = new Map<string, ErrorRecord>()
  let current: ErrorRecord | null = null
  for (const line of listing.split('\n')) {
    const hit = line.match(/^([^:]+):\d+:.*code: '(invoice\/[a-z0-9-]+)'(.*)$/)
    if (hit) {
      const [, file, codeName, rest] = hit
      if (/test/.test(file!)) {
        current = null
        continue
      }
      current = found.get(codeName!) ?? {
        code: codeName!,
        domain: 'invoice',
        status: null,
        message: null,
        retryable: null,
        source: { path: file!, symbol: codeName! },
      }
      found.set(codeName!, current)
      const message = rest!.match(/message: '([^']+)'/)?.[1]
      if (message && !current.message) current.message = message
      continue
    }
    const context = line.match(/^[^-]+-\d+-(.*)$/)
    if (context && current && !current.message) {
      const message = context[1]!.match(/message:\s*'([^']+)'/)?.[1]
      if (message) current.message = message
    }
    if (context && current && current.status === null) {
      const status = context[1]!.match(/status:\s*(\d{3})/)?.[1]
      if (status) current.status = Number(status)
    }
  }
  return [...found.values()].sort((a, b) => a.code.localeCompare(b.code))
}

// ------------------------------------------------------------- intro

function introUnit(service: PlatformService): Unit {
  const facts: Record<
    string,
    {
      definition: string
      topics: [string, string][]
      sources: { path: string; symbol?: string }[]
    }
  > = {
    core: {
      definition:
        'The Core API is the 876 platform backend: identity, organizations, memberships, apps, access, API keys and the shared directories.',
      topics: [
        [
          'Authentication',
          "Routes name a security tier. Most take a scoped secret key (`876_sk_…`) in `X-876-API-Key`; session routes also take an OAuth access token as a Bearer token; scheduler routes take the scheduler secret; public routes take none. Admin routes need a key whose grant includes the route's scope, such as `core.directory.write`.",
        ],
        [
          'Requests and responses',
          'Every JSON response is `{ data, error }`, applied by middleware. A failure returns `error` with `code` and `message`, as in `{ "code": "auth/no-session", "message": "No active session." }`.',
        ],
        [
          'Pagination',
          'Lists are list objects with `object: "list"` and the items in `data`.',
        ],
        [
          'SDKs',
          '`@876/core` exposes the platform client (`createPlatformClient`), and `@876/account` the session client for a signed-in user (`createCoreSessionClient`).',
        ],
      ],
      sources: [
        { path: 'apps/api/src/http/api-router.ts', symbol: 'createApiRouter' },
        {
          path: 'apps/api/src/http/openapi/registry.ts',
          symbol: 'SECURITY_SCHEMES',
        },
        {
          path: 'apps/api/src/http/envelope.ts',
          symbol: 'errorEnvelopeSchema',
        },
      ],
    },
    work: {
      definition:
        'The Work API owns tasks, events, reminders, calendars, alerts and their sync connections for an organization.',
      topics: [
        [
          'Authentication',
          "Organization routes need a credential with the route's Work scope, such as `work.reminders.read`; a signed-in member also needs the matching permission. A `work.platform.manage` credential reaches every organization. Operator routes take an internal operator credential, and scheduler routes the scheduler's secret.",
        ],
        [
          'Requests and responses',
          'Routes start with `/v1`. A success returns `{ "data": …, "error": null }`; a failure returns `{ "data": null, "error": { "code", "message" } }` with the error\'s HTTP status.',
        ],
        [
          'SDKs',
          '`@876/work` exposes the operator client, `createWorkOperatorClient`.',
        ],
      ],
      sources: [
        {
          path: 'apps/work-api/src/http/auth/guards.ts',
          symbol: 'createGuardResolver',
        },
        { path: 'apps/work-api/src/http/result.ts' },
        { path: 'apps/work-api/src/http/routes.ts' },
      ],
    },
    crm: {
      definition:
        'The CRM API owns leads, customers, requests, relationships, forms and support requests.',
      topics: [
        [
          'Authentication',
          'Callers present a scoped service token. `crm.platform.manage` is the operator tier; `crm.service.use` admits allowed first-party service apps; `crm.support.use` admits support callers; scheduler routes take `Authorization: Bearer` with the CRM cron secret.',
        ],
        [
          'Requests and responses',
          'Routes start with `/v1`. A success returns `{ "data": …, "error": null }`; a failure returns `{ "data": null, "error": { "code", "message" } }`.',
        ],
        [
          'SDKs',
          '`@876/crm` exposes the operator client, `createCrmOperatorClient`, and a support client, `createCrmSupportClient`.',
        ],
      ],
      sources: [
        {
          path: 'apps/crm-api/src/http/internal-auth.ts',
          symbol: 'requireInternal',
        },
        {
          path: 'apps/crm-api/src/http/service-auth.ts',
          symbol: 'requireInternalOrServiceApp',
        },
        {
          path: 'apps/crm-api/src/http/support-service-auth.ts',
          symbol: 'requireSupportService',
        },
        { path: 'apps/crm-api/src/http/result.ts' },
      ],
    },
    invoice: {
      definition:
        "The Invoice app's API routes serve the Invoice frontend. Resource operations are proxied to the service that owns them, mostly Billing, for a signed-in session.",
      topics: [
        [
          'Authentication',
          "Each operation needs a signed-in Invoice session, the operation's permission (such as `customers:read`) and its module turned on.",
        ],
        [
          'Operations',
          '`resource-operations.json` lists every resource operation with its method, path, owning service, permissions, pagination and SDK method.',
        ],
        [
          'SDKs',
          '`@876/invoice` exposes the session client, `createInvoiceSessionClient`.',
        ],
      ],
      sources: [
        {
          path: 'apps/invoice/src/lib/api/resource-proxy.ts',
          symbol: 'proxy876BillingRequest',
        },
        { path: 'apps/invoice/src/lib/api/resource-operations.json' },
        { path: 'packages/invoice/src/session/index.ts' },
      ],
    },
  }
  const entry = facts[service.id]!
  return {
    unitKey: `concept:${service.apiContainer}/how-the-${service.id}-api-works`,
    kind: 'concept',
    title: `How the ${service.apiName} works`,
    summary: `What every ${service.apiName} request shares: credentials, the response envelope and the SDKs.`,
    fields: {
      definition: entry.definition,
      invariants: entry.topics
        .filter(([heading]) => heading !== 'SDKs')
        .map(([heading]) => heading),
      relationships: entry.topics
        .filter(([heading]) => heading === 'SDKs')
        .map(([, body]) => body.replace(/`/g, '')),
    },
    sections: [
      { heading: 'Definition', markdown: entry.definition },
      {
        heading: 'Invariants',
        markdown: entry.topics
          .filter(([heading]) => heading !== 'SDKs')
          .map(([heading, body]) => `### ${heading}\n\n${body}`)
          .join('\n\n'),
      },
      {
        heading: 'Relationships',
        markdown: entry.topics
          .filter(([heading]) => heading === 'SDKs')
          .map(([heading, body]) => `### ${heading}\n\n${body}`)
          .join('\n\n'),
      },
    ],
    sources: entry.sources,
    confidence: 'observed',
  }
}

// ------------------------------------------------------------- reused CRM units

/** The units written for CRM requests earlier (06-docs-units.json) whose sources still exist. */
async function reusedCrmUnits(
  monorepo: string,
  generatedKeys: Set<string>
): Promise<Unit[]> {
  const path = join(
    monorepo,
    'plans/crm-requests-completion/reports/06-docs-units.json'
  )
  if (!existsSync(path)) return []
  const file = JSON.parse(await readFile(path, 'utf8')) as { batches: Unit[][] }
  const out: Unit[] = []
  for (const unit of file.batches.flat()) {
    if (unit.kind === 'endpoint') {
      count('reused.skipped-old-endpoint-key')
      continue
    }
    if (generatedKeys.has(unit.unitKey)) {
      count('reused.skipped-duplicate')
      continue
    }
    const missing = unit.sources.filter(
      (source) => !existsSync(join(monorepo, source.path))
    )
    if (missing.length) {
      count('reused.skipped-missing-source')
      continue
    }
    out.push(unit)
    count('reused')
  }
  return out
}

// ------------------------------------------------------------- main

async function main() {
  const args = process.argv.slice(2)
  const flag = (name: string) => {
    const index = args.indexOf(name)
    return index >= 0 ? args[index + 1] : undefined
  }
  const id = flag('--service')
  const monorepo = resolve(flag('--monorepo') ?? '../876')
  const outRoot = resolve(
    flag('--out') ?? 'plans/documentation-publications/docs-units'
  )
  if (!id || !SERVICES[id])
    throw new Error('Pass --service core|work|crm|invoice.')
  const service = SERVICES[id]!
  const discoveryDir = resolve('plans/documentation-publications/discovery')

  let endpoints: EndpointInput[]
  let discoveredEndpoints: number
  if (id === 'core' || id === 'work') {
    const document = await json(join(discoveryDir, `${id}-api-routes.json`))
    endpoints = apiRouterEndpoints(service, document)
    discoveredEndpoints = endpoints.length
  } else if (id === 'crm') {
    const entities = entitiesOf(await json(join(discoveryDir, 'crm-api.json')))
    endpoints = crmEndpoints(service, entities)
    discoveredEndpoints = endpoints.length
  } else {
    const manifest = await json(
      join(monorepo, 'apps/invoice/src/lib/api/resource-operations.json')
    )
    endpoints = invoiceEndpoints(service, manifest)
    discoveredEndpoints = (manifest.operations as unknown[]).length
  }

  const folder = join(outRoot, service.folder)
  await rm(folder, { recursive: true, force: true })
  await mkdir(folder, { recursive: true })
  let fileNumber = 0
  const written: string[] = []
  const unitKeys = new Set<string>()
  const emit = async (topic: string, units: Unit[]) => {
    for (const [index, chunk] of batches(units).entries()) {
      fileNumber += 1
      const name = `${String(fileNumber).padStart(3, '0')}-${topic}${units.length > 8 ? `-${index + 1}` : ''}`
      for (const unit of chunk) unitKeys.add(unit.unitKey)
      const batch: DocsWriteUnitsInput = {
        batchId: `docs-${service.prefix}-${name.slice(4)}`,
        units: chunk,
      }
      await writeFile(
        join(folder, `${name}.json`),
        `${JSON.stringify(batch, null, 2)}\n`
      )
      written.push(name)
    }
  }

  await emit('introduction', [introUnit(service)])
  count('introduction')

  const byGroup = new Map<string, EndpointInput[]>()
  for (const endpoint of endpoints.sort(
    (a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method)
  ))
    byGroup.set(endpoint.group, [
      ...(byGroup.get(endpoint.group) ?? []),
      endpoint,
    ])
  for (const [group, list] of [...byGroup.entries()].sort(([a], [b]) =>
    a.localeCompare(b)
  ))
    await emit(
      `api-${slug(group)}`,
      list.map((endpoint) => endpointUnit(service, endpoint))
    )

  const sdkCounts: Record<string, { resources: number; methods: number }> = {}
  for (const sdk of service.sdks) {
    const scoped: ServiceConfig = {
      ...service,
      sdkPackage: sdk.packageName,
      sdkContainer: sdk.container,
      sdkPathPrefix: sdk.pathPrefix,
      name: sdk.label,
    }
    const entities = entitiesOf(
      await json(join(discoveryDir, sdk.discovery))
    ).map((entity) => ({
      ...entity,
      key: rekey(entity.key, sdk.container),
      parentKey: entity.parentKey
        ? rekey(entity.parentKey, sdk.container)
        : undefined,
    }))
    const resources = entities.filter(
      (entity) => entity.kind === 'sdk-resource'
    )
    const methods = entities.filter((entity) => entity.kind === 'sdk-method')
    sdkCounts[sdk.packageName] = {
      resources: resources.length,
      methods: methods.length,
    }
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
      await emit(
        `sdk-${slug(sdk.packageName.replace('@876/', ''))}-${slug(resource.name)}`,
        [
          sdkResourceUnit(
            scoped,
            resource,
            resource.key,
            own.map((method) => method.name)
          ),
          ...own.map((method) =>
            sdkMethodUnit(scoped, method, method.key, resource.name, null, [])
          ),
        ]
      )
    }
  }

  const errors =
    id === 'invoice'
      ? invoiceErrors(monorepo)
      : await registryErrors(monorepo, service.errorDomains!)
  const errorsByDomain = new Map<string, ErrorRecord[]>()
  for (const record of errors.sort((a, b) => a.code.localeCompare(b.code)))
    errorsByDomain.set(record.domain, [
      ...(errorsByDomain.get(record.domain) ?? []),
      record,
    ])
  for (const [domain, list] of [...errorsByDomain.entries()].sort(([a], [b]) =>
    a.localeCompare(b)
  ))
    await emit(
      `errors-${slug(domain)}`,
      list.map((record) => errorUnit(service, record, []))
    )

  if (id === 'crm') {
    const reused = await reusedCrmUnits(monorepo, unitKeys)
    if (reused.length) await emit('crm-requests-pages', reused)
  }

  const summary = {
    service: id,
    discovered: {
      endpoints: discoveredEndpoints,
      sdks: sdkCounts,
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

main().catch((error: unknown) => {
  process.stderr.write(
    `${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`
  )
  process.exitCode = 1
})
