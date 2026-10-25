/**
 * The machine-credential scope catalog.
 *
 * A scope names one capability of one 876 service, as
 * `<service>.<resource>.<action>`. It is granted to an API key and checked by
 * the service that owns the capability; it is not a user permission and not a
 * feature flag. Scopes are named after the service that owns the data, never
 * after a product: Invoice and Books both reach Billing, so both hold
 * `billing.*` scopes.
 *
 * The catalog is code, not seeded rows. A key may only hold scopes listed here,
 * and a key's persisted scopes that later disappear from the catalog stop
 * authorizing anything.
 */

export const API_SERVICES = [
  'core',
  'billing',
  'crm',
  'commerce',
  'work',
  'projects',
  'time',
  'hr',
  'storage',
  'communications',
  'couriers',
  'widgets',
  'documents',
  'events',
] as const

export type ApiService = (typeof API_SERVICES)[number]

/**
 * Where a key's grants apply.
 *
 * - `platform`: any organization, and requests that name no organization.
 * - `entitled-organizations`: any organization with an active subscription to
 *   the key's app, checked each time a service token is issued.
 * - `organization`: exactly the one organization recorded on the key.
 */
export const API_KEY_BOUNDARIES = [
  'platform',
  'entitled-organizations',
  'organization',
] as const

export type ApiKeyBoundary = (typeof API_KEY_BOUNDARIES)[number]

export type ApiScopeDefinition = {
  key: string
  service: ApiService
  resource: string
  action: string
  label: string
  description: string
  /** The boundaries a key holding this scope may be created with. */
  boundaries: readonly ApiKeyBoundary[]
}

const ALL_BOUNDARIES = API_KEY_BOUNDARIES
const PLATFORM_ONLY = ['platform'] as const

const SERVICE_LABELS: Record<ApiService, string> = {
  core: 'Core platform',
  billing: 'Billing',
  crm: 'CRM',
  commerce: 'Commerce',
  work: 'Work',
  projects: 'Projects',
  time: 'Time',
  hr: 'HR',
  storage: 'Storage',
  communications: 'Communications',
  couriers: 'Couriers',
  widgets: 'Widgets',
  documents: 'Documents',
  events: 'Events',
}

export function apiServiceLabel(service: ApiService): string {
  return SERVICE_LABELS[service]
}

function scope(
  service: ApiService,
  resource: string,
  action: string,
  label: string,
  description: string,
  boundaries: readonly ApiKeyBoundary[]
): ApiScopeDefinition {
  return {
    key: `${service}.${resource}.${action}`,
    service,
    resource,
    action,
    label,
    description,
    boundaries,
  }
}

function readWrite(
  service: ApiService,
  resource: string,
  noun: string,
  boundaries: readonly ApiKeyBoundary[]
): ApiScopeDefinition[] {
  return [
    scope(
      service,
      resource,
      'read',
      `Read ${noun}`,
      `List and retrieve ${noun}.`,
      boundaries
    ),
    scope(
      service,
      resource,
      'write',
      `Write ${noun}`,
      `Create, update, and delete ${noun}.`,
      boundaries
    ),
  ]
}

/**
 * Full operator authority over one service — what that service's shared
 * internal key granted before per-key scopes existed. Platform-only, because
 * the receiving service does not bound these routes to one organization.
 */
function platformManage(service: ApiService): ApiScopeDefinition {
  return scope(
    service,
    'platform',
    'manage',
    `Manage ${SERVICE_LABELS[service]}`,
    `Operator access to every ${SERVICE_LABELS[service]} route, across organizations.`,
    PLATFORM_ONLY
  )
}

/** Core resource scopes. Every admin-tier Core route resolves to one of these. */
const CORE_RESOURCES: ReadonlyArray<
  readonly [
    resource: string,
    noun: string,
    boundaries?: readonly ApiKeyBoundary[],
  ]
> = [
  // CORE_RESOURCES_BEGIN — one entry per Core admin resource.
  ['access-policies', 'access policies', PLATFORM_ONLY],
  ['addresses', 'addresses'],
  ['api-keys', 'API keys', PLATFORM_ONLY],
  ['app-access', 'app access', PLATFORM_ONLY],
  ['apps', 'apps', PLATFORM_ONLY],
  ['audit-events', 'audit events'],
  ['auth', 'auth', PLATFORM_ONLY],
  ['auth-attempts', 'auth attempts', PLATFORM_ONLY],
  ['billing', 'billing'],
  ['communications', 'communications'],
  ['devices', 'devices', PLATFORM_ONLY],
  ['directory', 'directory'],
  ['features', 'features'],
  ['memberships', 'memberships'],
  ['modules', 'modules'],
  ['onboarding', 'onboarding', PLATFORM_ONLY],
  ['organizations', 'organizations'],
  ['products', 'products'],
  ['provisioning', 'provisioning', PLATFORM_ONLY],
  ['security', 'security', PLATFORM_ONLY],
  ['sessions', 'sessions', PLATFORM_ONLY],
  ['users', 'users', PLATFORM_ONLY],
  // CORE_RESOURCES_END
]

const CORE_SCOPES: ApiScopeDefinition[] = [
  scope(
    'core',
    'auth',
    'session',
    'Sign users in',
    'Run the auth bridge for this app and act for users signed in to it.',
    PLATFORM_ONLY
  ),
  ...CORE_RESOURCES.flatMap(([resource, noun, boundaries = ALL_BOUNDARIES]) =>
    readWrite('core', resource, noun, boundaries)
  ),
]

const BILLING_SCOPES: ApiScopeDefinition[] = [
  ...readWrite('billing', 'currencies', 'currencies', ALL_BOUNDARIES),
  ...readWrite('billing', 'customers', 'customers', ALL_BOUNDARIES),
  ...readWrite('billing', 'invoices', 'invoices', ALL_BOUNDARIES),
  ...readWrite('billing', 'items', 'items', ALL_BOUNDARIES),
  ...readWrite('billing', 'payments', 'payments', ALL_BOUNDARIES),
  ...readWrite('billing', 'projects', 'project billing', ALL_BOUNDARIES),
  ...readWrite('billing', 'quotes', 'quotes', ALL_BOUNDARIES),
  ...readWrite('billing', 'sales-receipts', 'sales receipts', ALL_BOUNDARIES),
  ...readWrite('billing', 'taxes', 'taxes', ALL_BOUNDARIES),
  scope(
    'billing',
    'organizations',
    'read',
    'Read finance organizations',
    'Retrieve the finance workspace for an organization.',
    ALL_BOUNDARIES
  ),
  scope(
    'billing',
    'plans',
    'read',
    'Read plans',
    'List and retrieve subscription plans.',
    ALL_BOUNDARIES
  ),
  scope(
    'billing',
    'subscriptions',
    'read',
    'Read subscriptions',
    'List and retrieve subscriptions.',
    ALL_BOUNDARIES
  ),
  platformManage('billing'),
  scope(
    'billing',
    'jobs',
    'run',
    'Run billing jobs',
    'Trigger scheduled billing runs.',
    PLATFORM_ONLY
  ),
  scope(
    'billing',
    'worker',
    'run',
    'Run the billing worker',
    'Claim and complete queued billing work.',
    PLATFORM_ONLY
  ),
]

const SERVICE_SCOPES: ApiScopeDefinition[] = [
  platformManage('commerce'),
  scope(
    'commerce',
    'service',
    'use',
    'Use Commerce as a first-party app',
    'Call Commerce service routes.',
    PLATFORM_ONLY
  ),
  platformManage('crm'),
  scope(
    'crm',
    'service',
    'use',
    'Use CRM as a first-party app',
    'Call the CRM service routes available to first-party apps.',
    PLATFORM_ONLY
  ),
  scope(
    'crm',
    'support',
    'use',
    'Use CRM support',
    'Call the CRM support-request routes.',
    PLATFORM_ONLY
  ),
  platformManage('work'),
  scope(
    'work',
    'notifications',
    'dispatch',
    'Dispatch Work notifications',
    'Deliver queued Work notifications.',
    PLATFORM_ONLY
  ),
  platformManage('projects'),
  scope(
    'projects',
    'capture',
    'write',
    'Capture agent artifacts',
    'Register harness sessions and upload policy-authorized transcript and trace artifacts.',
    PLATFORM_ONLY
  ),
  platformManage('time'),
  scope(
    'time',
    'service',
    'use',
    'Use Time as a first-party app',
    'Call the Time service routes available to first-party apps.',
    PLATFORM_ONLY
  ),
  platformManage('hr'),
  scope(
    'hr',
    'service',
    'use',
    'Use HR as a first-party app',
    'Call the HR service routes available to first-party apps.',
    PLATFORM_ONLY
  ),
  platformManage('storage'),
  scope(
    'storage',
    'jobs',
    'run',
    'Run storage jobs',
    'Trigger scheduled storage maintenance.',
    PLATFORM_ONLY
  ),
  platformManage('communications'),
  platformManage('couriers'),
  scope(
    'events',
    'auth',
    'session',
    'Act for Events users',
    'Call Events routes on behalf of signed-in users.',
    PLATFORM_ONLY
  ),
  scope(
    'couriers',
    'auth',
    'session',
    'Act for couriers users',
    'Call Couriers routes on behalf of signed-in users.',
    PLATFORM_ONLY
  ),
  scope(
    'couriers',
    'integration',
    'use',
    'Use the Couriers integration',
    'Call the Couriers integration routes.',
    PLATFORM_ONLY
  ),
  scope(
    'widgets',
    'service',
    'use',
    'Use Widgets as a first-party app',
    'Call the Widgets service routes.',
    PLATFORM_ONLY
  ),
  scope(
    'documents',
    'render',
    'write',
    'Render documents',
    'Render HTML documents to PDF.',
    PLATFORM_ONLY
  ),
]

export const apiScopeCatalog: readonly ApiScopeDefinition[] = [
  ...CORE_SCOPES,
  ...BILLING_SCOPES,
  ...SERVICE_SCOPES,
]

const SCOPES_BY_KEY: ReadonlyMap<string, ApiScopeDefinition> = new Map(
  apiScopeCatalog.map((definition) => [definition.key, definition])
)

export function isApiService(value: unknown): value is ApiService {
  return (
    typeof value === 'string' &&
    (API_SERVICES as readonly string[]).includes(value)
  )
}

export function isApiKeyBoundary(value: unknown): value is ApiKeyBoundary {
  return (
    typeof value === 'string' &&
    (API_KEY_BOUNDARIES as readonly string[]).includes(value)
  )
}

export function getApiScope(key: string): ApiScopeDefinition | undefined {
  return SCOPES_BY_KEY.get(key)
}

export function isApiScope(value: unknown): value is string {
  return typeof value === 'string' && SCOPES_BY_KEY.has(value)
}

export function scopesForService(
  service: ApiService
): readonly ApiScopeDefinition[] {
  return apiScopeCatalog.filter((definition) => definition.service === service)
}

/** The catalog scopes, among `scopes`, that belong to `service`. */
export function grantedScopesForService(
  scopes: readonly string[],
  service: ApiService
): string[] {
  return scopes.filter((key) => SCOPES_BY_KEY.get(key)?.service === service)
}

export type ApiScopeGrantProblem =
  | { code: 'unknown-scope'; scope: string }
  | { code: 'boundary-not-allowed'; scope: string; boundary: ApiKeyBoundary }

/**
 * Why a proposed grant is invalid, or an empty list when it is valid.
 *
 * Every scope must exist in the catalog and permit the key's boundary.
 */
export function validateApiScopeGrant(
  scopes: readonly string[],
  boundary: ApiKeyBoundary
): ApiScopeGrantProblem[] {
  const problems: ApiScopeGrantProblem[] = []
  for (const key of scopes) {
    const definition = SCOPES_BY_KEY.get(key)
    if (!definition) problems.push({ code: 'unknown-scope', scope: key })
    else if (!definition.boundaries.includes(boundary))
      problems.push({ code: 'boundary-not-allowed', scope: key, boundary })
  }

  return problems
}

export type ApiScopeTemplate = {
  key: string
  label: string
  scopes: readonly string[]
}

/** Presets that only pre-select scopes; the grant is always the scope list. */
export const API_SCOPE_TEMPLATES: readonly ApiScopeTemplate[] = [
  {
    key: 'read-only',
    label: 'Read-only',
    scopes: apiScopeCatalog
      .filter(
        (definition) =>
          definition.action === 'read' &&
          definition.boundaries.includes('organization')
      )
      .map((definition) => definition.key),
  },
  {
    key: 'accounting-integration',
    label: 'Accounting integration',
    scopes: [
      'billing.customers.read',
      'billing.invoices.read',
      'billing.payments.read',
      'billing.items.read',
      'billing.taxes.read',
      'billing.currencies.read',
    ],
  },
  {
    key: 'invoicing-integration',
    label: 'Invoicing integration',
    scopes: [
      'billing.customers.read',
      'billing.customers.write',
      'billing.invoices.read',
      'billing.invoices.write',
      'billing.quotes.read',
      'billing.quotes.write',
      'billing.payments.read',
      'billing.items.read',
    ],
  },
]
