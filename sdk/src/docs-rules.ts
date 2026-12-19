import type {
  DocsDepth,
  DocsProjectType,
  DocsUnitKind,
} from './docs-templates.js'

/**
 * Documentation contract: which pages a change requires. Wording here is
 * served to agents verbatim, so keep it short and imperative.
 *
 * Tiers:
 * - contract: a public or machine-read interface changed. A fresh page is
 *   required; no-impact is not accepted. Blocks successful completion.
 * - behaviour: internal behaviour changed. Update the page, or record a
 *   specific no-impact reason. Blocks verified completion while open.
 * - informational: worth a page; never blocks.
 */
export const DOCS_REQUIREMENT_TIERS = [
  'contract',
  'behaviour',
  'informational',
] as const
export type DocsRequirementTier = (typeof DOCS_REQUIREMENT_TIERS)[number]

export const DOCS_GATES = ['off', 'contracts', 'all'] as const
export type DocsGate = (typeof DOCS_GATES)[number]

/**
 * Unit kinds whose requirements come from discovered entities (D05): a
 * changed path bound to one of these entities is mapped through discovery,
 * and the path rules below apply only to what discovery does not cover,
 * such as business rules, permissions and runbooks.
 */
export const DOCS_DISCOVERED_UNIT_KINDS: ReadonlySet<string> = new Set([
  'endpoint',
  'sdk-resource',
  'sdk-method',
  'type',
  'error',
])

export interface DocsRule {
  id: string
  tier: DocsRequirementTier
  kind: DocsUnitKind
  minDepth: DocsDepth
  /** Short name shown in lists. */
  label: string
  /** What the agent must publish, served verbatim. */
  requires: string
  /** Path patterns, matched against workspace-relative paths. */
  paths?: readonly RegExp[]
  /** Restrict to containers of these project types. */
  containerTypes?: readonly DocsProjectType[]
  /**
   * Risk rules (D11): matched at every depth. `segment` matches one path
   * segment's stem (the text before its first dot) and names the page when
   * no Software owner is known.
   */
  risk?: { segment: RegExp }
}

/** The stem of a path segment: `auth.routes.ts` → `auth`. */
export function docsSegmentStem(segment: string): string {
  return segment.replace(/\..*$/, '')
}

/**
 * A risk rule's segment matcher. `anywhere` terms may follow a prefix
 * (`scoped-auth`, `api-credentials`); `leading` terms must start the segment,
 * so `agent-sessions` is not a sign-in session.
 */
function riskSegment(anywhere: string, leading?: string): RegExp {
  const alternatives = [`(?:[^/]*[-_])?(?:${anywhere})`]
  if (leading) alternatives.push(`(?:${leading})`)
  return new RegExp(`^(?:${alternatives.join('|')})(?:[-_][^/]*)?$`, 'i')
}

/**
 * Path patterns for a risk rule: any segment whose stem matches. With
 * `skipContainerRoot`, the folder directly under apps/, packages/ or
 * services/ does not count, so `apps/invoice/**` is not all money.
 */
function riskPaths(
  segment: RegExp,
  { skipContainerRoot = false }: { skipContainerRoot?: boolean } = {}
): readonly RegExp[] {
  const body = segment.source.replace(/^\^/, '').replace(/\$$/, '')
  const guard = skipContainerRoot
    ? '(?<!(?:^|/)(?:apps|packages|services))'
    : ''
  return [new RegExp(`${guard}(?:^|/)${body}(?:\\.[^/]*)?(?:/|$)`, 'i')]
}

const AUTH_SEGMENT = riskSegment(
  'auth|authn|authentication|oidc|oauth2?|sso|saml|login|logout|sign-?in|sign-?out|sign-?up|passkeys?|mfa|session-cookies?|service-tokens?|api-tokens?|access-tokens?|refresh-tokens?',
  'sessions?|tokens?'
)
const SECRETS_SEGMENT = riskSegment(
  'secrets?|vaults?|credentials?|key-?management|kms'
)
const MONEY_SEGMENT = riskSegment(
  'invoices?|payments?|tax(?:es)?|tax-rates?|currenc(?:y|ies)|amounts?|prices?|pricing|price-lists?|billing|refunds?'
)
const MESSAGES_SEGMENT = riskSegment(
  'emails?|mail|mailers?|sms|notifications?|reminders?|(?:email|mail|sms|message|notification)s?-templates?'
)
const INTEGRATIONS_SEGMENT = riskSegment(
  'webhooks?|oauth2?|google|providers?|connectors?|integrations?|workos|stripe|twilio|resend|postmark|sendgrid'
)
const PERMISSIONS_SEGMENT = riskSegment(
  'permissions?|roles?|access|access-polic(?:y|ies)|authoriz\\w*|guards?|rbac|acl'
)

const TEST_PATH =
  /(?:^|\/)(?:__tests__|__fixtures__|__mocks__|tests?|fixtures|e2e|stories)\/|\.(?:test|spec|stories)\.[cm]?[jt]sx?$|\.snap$/

/** Paths that never create a requirement. */
export function isDocsExemptPath(path: string): boolean {
  return (
    TEST_PATH.test(path) ||
    /(?:^|\/)(?:dist|build|\.next|node_modules|coverage|generated)\//.test(
      path
    ) ||
    /(?:^|\/)(?:pnpm-lock\.yaml|package-lock\.json|yarn\.lock|tsconfig[^/]*\.json|\.gitignore|\.prettierrc[^/]*|eslint[^/]*\.[cm]?js)$/.test(
      path
    ) ||
    /\.(?:md|mdx|png|jpe?g|gif|svg|ico|webp|woff2?|css)$/.test(path)
  )
}

/**
 * A path collects every rule that matches it (D11); requirements are then
 * de-duplicated by the page they point to. A rule without `paths` is a
 * fallback, used only when no path rule matched. Risk rules (`risk`) apply at
 * every depth.
 */
export const DOCS_RULES: readonly DocsRule[] = [
  {
    id: 'sdk-surface',
    tier: 'contract',
    kind: 'sdk-method',
    minDepth: 'standard',
    label: 'SDK public surface',
    requires:
      'Publish an sdk-resource page for each resource and an sdk-method page for each exported method you added or changed: exact signature, typed parameters, return type, errors and a TypeScript example.',
    containerTypes: ['library-sdk'],
    paths: [
      /(?:^|\/)src\/index\.[cm]?[jt]sx?$/,
      /(?:^|\/)src\/(?:resources|client|contracts|types|api)(?:\/|\.)/,
      /(?:^|\/)package\.json$/,
      /\.d\.ts$/,
    ],
  },
  {
    id: 'ui-kit-component',
    tier: 'contract',
    kind: 'component',
    minDepth: 'standard',
    label: 'Shared UI component',
    requires:
      'Publish a component page for each exported component you added or changed: import path, props with types and defaults, variants and accessibility.',
    containerTypes: ['ui-kit'],
    paths: [/\.(?:tsx|jsx|vue|svelte)$/],
  },
  {
    id: 'http-route',
    tier: 'contract',
    kind: 'endpoint',
    minDepth: 'standard',
    label: 'HTTP endpoint',
    requires:
      'Publish an endpoint page for each route you added or changed: method, path, auth, permissions and data scope, parameters, request and response schemas, errors, side effects and an example.',
    paths: [
      /(?:^|[/.])(?:routes?|controllers?|handlers?)(?:[/.]|$)/,
      /(?:^|\/)app\/(?:.*\/)?route\.[cm]?[jt]s$/,
      /(?:^|\/)pages\/api\//,
      /(?:^|\/)openapi[^/]*\.(?:json|ya?ml)$/,
    ],
  },
  {
    id: 'data-model',
    tier: 'contract',
    kind: 'data-model',
    minDepth: 'standard',
    label: 'Data model',
    requires:
      'Publish a data-model page for each model or table you added or changed: fields with types and defaults, relations, indexes and constraints.',
    paths: [
      /\.prisma$/,
      /(?:^|\/)migrations\/.+\.sql$/,
      /(?:^|\/)(?:schema|models?)\.sql$/,
      /(?:^|\/)db\/schema(?:\/|\.)/,
    ],
  },
  {
    id: 'event',
    tier: 'contract',
    kind: 'event',
    minDepth: 'standard',
    label: 'Event or webhook',
    requires:
      'Publish an event page for each event or webhook you added or changed: payload schema, producer, consumers, delivery and ordering guarantees, and an example.',
    paths: [/(?:^|\/)(?:events?|webhooks?)(?:\/|\.)/],
  },
  {
    id: 'statistics',
    tier: 'behaviour',
    kind: 'metric',
    minDepth: 'standard',
    label: 'Metric or analytics report',
    requires:
      'Refresh the generated metric and analytics-report pages with the docs.collect_reference workflow (generator statistics), or record a specific no-impact reason.',
    paths: [
      /(?:^|\/)(?:metrics|reports|statistics)\/.+\.[cm]?[jt]sx?$/,
      /(?:^|\/)statistics\.[cm]?[jt]s$/,
    ],
  },
  {
    id: 'cli-command',
    tier: 'contract',
    kind: 'cli-command',
    minDepth: 'standard',
    label: 'CLI command',
    requires:
      'Publish a cli-command page for each command you added or changed: usage, arguments, flags with defaults and environment variables, and exit codes.',
    paths: [/(?:^|\/)(?:bin|commands?)\//],
    containerTypes: ['cli'],
  },
  {
    id: 'permissions',
    tier: 'behaviour',
    kind: 'permissions',
    minDepth: 'basic',
    label: 'Permissions',
    requires:
      'Publish or update the permissions page for what this code protects: the roles, each permission and what it allows, which records each role can reach, and every place a permission is checked.',
    paths: [
      /(?:^|\/|[-_.])(?:permissions?|roles?|access|authoriz\w*|guards?)(?:[-_.][^/]*)?\.[cm]?[jt]sx?$/,
      ...riskPaths(PERMISSIONS_SEGMENT),
    ],
    risk: { segment: PERMISSIONS_SEGMENT },
  },
  {
    id: 'authentication',
    tier: 'behaviour',
    kind: 'workflow',
    minDepth: 'basic',
    label: 'Sign-in and sessions',
    requires:
      'Publish or update the workflow page for how people and clients sign in: each sign-in method, what starts and ends a session, how long it lasts, what is stored and where, and what happens when sign-in fails.',
    paths: riskPaths(AUTH_SEGMENT),
    risk: { segment: AUTH_SEGMENT },
  },
  {
    id: 'secrets',
    tier: 'behaviour',
    kind: 'integration',
    minDepth: 'basic',
    label: 'Secrets and credentials',
    requires:
      'Publish or update the integration page for the credentials this code handles: what is stored, where, how it is protected, who can read it and how long it is kept (dataHandling). Never include a value.',
    paths: riskPaths(SECRETS_SEGMENT),
    risk: { segment: SECRETS_SEGMENT },
  },
  {
    id: 'money',
    tier: 'behaviour',
    kind: 'business-rule',
    minDepth: 'basic',
    label: 'Money',
    requires:
      'Publish or update the business-rule page for each amount this code calculates or moves: the rule in one sentence, a worked example in money, every case and its outcome, rounding and currency, which countries it applies in, and what can go wrong.',
    paths: riskPaths(MONEY_SEGMENT, { skipContainerRoot: true }),
    risk: { segment: MONEY_SEGMENT },
  },
  {
    id: 'messages',
    tier: 'behaviour',
    kind: 'message',
    minDepth: 'basic',
    label: 'Customer emails and messages',
    requires:
      'Publish or update a message page for each email, SMS or notification this code sends: when it is sent, who receives it, its contents and variables, how to turn it off, delivery statuses, what happens when delivery fails and how a retry avoids a duplicate.',
    paths: riskPaths(MESSAGES_SEGMENT),
    risk: { segment: MESSAGES_SEGMENT },
  },
  {
    id: 'external-integration',
    tier: 'behaviour',
    kind: 'integration',
    minDepth: 'basic',
    label: 'Connection to another service',
    requires:
      'Publish or update the integration page for this connection: what connecting does, limits, the permissions asked for and why, what is stored, what disconnecting stops, and each way the connection breaks with what the system does and what the user sees.',
    paths: riskPaths(INTEGRATIONS_SEGMENT),
    risk: { segment: INTEGRATIONS_SEGMENT },
  },
  {
    id: 'business-rule',
    tier: 'behaviour',
    kind: 'business-rule',
    minDepth: 'standard',
    label: 'Business rule',
    requires:
      'Publish or update a business-rule page for each rule this code applies: the rule in one sentence, its status (specified, observed or undefined), inputs, formula, edge cases, where it is enforced, and open questions.',
    paths: [
      /(?:^|\/|[-_.])(?:pricing|prices?|fees?|late-?fees?|tax(?:es)?|discounts?|coupons?|proration|refunds?|dunning|polic(?:y|ies)|rules?|entitlements?|quotas?|limits?|billing-?rules?)(?:[-_.][^/]*)?\.[cm]?[jt]sx?$/,
    ],
  },
  {
    id: 'job',
    tier: 'behaviour',
    kind: 'job',
    minDepth: 'standard',
    label: 'Background job',
    requires:
      'Publish or update a job page: trigger or schedule, inputs and outputs, retries, idempotency and recovery.',
    paths: [/(?:^|\/)(?:jobs?|workers?|cron|queues?|schedulers?)(?:\/|\.)/],
  },
  {
    id: 'integration',
    tier: 'behaviour',
    kind: 'integration',
    minDepth: 'standard',
    label: 'Integration',
    requires:
      'Publish or update an integration page: provider, direction, operations used, credential type and config key (never a value), data shared and failure behaviour.',
    paths: [
      /(?:^|\/)(?:integrations?|providers?|adapters?|clients?|connectors?)\//,
    ],
  },
  {
    id: 'runbook',
    tier: 'behaviour',
    kind: 'runbook',
    minDepth: 'extensive',
    label: 'Runbook',
    requires:
      'Publish or update the runbook of the service this deploys: how a change reaches production, how to roll back, how to tell it is healthy and what it depends on.',
    paths: [
      /(?:^|\/)(?:netlify\.toml|vercel\.(?:json|ts)|render\.ya?ml|Dockerfile[^/]*|docker-compose[^/]*\.ya?ml)$/,
      /(?:^|\/)\.github\/workflows\/.+\.ya?ml$/,
      /(?:^|\/)deploy\//,
    ],
  },
  {
    id: 'config',
    tier: 'behaviour',
    kind: 'config',
    minDepth: 'standard',
    label: 'Configuration',
    requires:
      'Update the config page: every key with type, default, whether it is required or secret, and its scope. Never include values.',
    paths: [
      /(?:^|\/)\.env\.example$/,
      /(?:^|\/)(?:config|configuration|env)\.[cm]?[jt]s$/,
    ],
  },
  {
    id: 'error',
    tier: 'behaviour',
    kind: 'error',
    minDepth: 'standard',
    label: 'Error codes',
    requires:
      'Update the error page for each code you added or changed: meaning, status, causes, resolution and whether it is retryable.',
    paths: [/(?:^|\/)errors?(?:\/|\.[cm]?[jt]s$)/],
  },
  {
    id: 'ui-surface',
    tier: 'behaviour',
    kind: 'ui-surface',
    minDepth: 'extensive',
    label: 'Screen',
    requires:
      'Publish or update a ui-surface page for each screen you added or changed: what it is for, where it is, who sees it, its parts, what each control does and what it shows when empty, loading or failed.',
    paths: [
      /(?:^|\/)app\/(?:.*\/)?page\.[jt]sx?$/,
      /(?:^|\/)(?:screens|views|pages)\/.+\.(?:tsx|jsx|vue|svelte)$/,
    ],
  },
  {
    id: 'component',
    tier: 'informational',
    kind: 'component',
    minDepth: 'standard',
    label: 'Component',
    requires:
      'Consider a component page when the component is reused or has non-obvious props.',
    paths: [/(?:^|\/)components\/.+\.(?:tsx|jsx|vue|svelte)$/],
  },
  {
    id: 'module',
    tier: 'informational',
    kind: 'module',
    minDepth: 'standard',
    label: 'Module',
    requires:
      'Add to the owning feature, subsystem or module page when the change alters what the code is responsible for.',
  },
]

/** Requirements that do not come from a path pattern. */
export const DOCS_STATE_RULES = {
  containerOverview: {
    id: 'container-overview',
    tier: 'contract',
    kind: 'overview',
    minDepth: 'basic',
    label: 'New application or package',
    requires:
      'Publish an overview page for this application or package: purpose, who uses it, capabilities, quickstart and boundaries. Use the architecture template as well when it has more than one runtime part.',
  },
  featureIssue: {
    id: 'feature-issue',
    tier: 'behaviour',
    kind: 'feature',
    minDepth: 'basic',
    label: 'Feature delivered',
    requires:
      'Publish or update the feature page for the capability this Issue delivers: purpose, entry points, behaviour, business rules, dependencies and limits. Add a workflow page when the feature runs a multi-step sequence across components.',
  },
  packageQuickstart: {
    id: 'package-quickstart',
    tier: 'behaviour',
    kind: 'quickstart',
    minDepth: 'extensive',
    label: 'Quickstart',
    requires:
      'Publish a quickstart page for this package: what the reader will have working, what they need first, each step with code that runs as written, and what they see when it worked.',
  },
} as const satisfies Record<string, Omit<DocsRule, 'paths' | 'containerTypes'>>

/** Agent-facing messages, served verbatim. `{n}` is a count. */
export const DOCS_MESSAGES = {
  contractBlocker:
    'Public contract changed without documentation ({n}). The code stays merged; Issue completion waits until each required page has a draft from the docs.write workflow, or until someone who maintains Docs records an exception. No-impact is not accepted for contracts.',
  behaviourBlocker:
    'Docs assessment open ({n}). Update the required pages with the docs.write workflow, or record a specific no-impact reason with the docs.check workflow.',
  gateAll:
    'Required documentation is missing ({n}). Publish the pages with the docs.write workflow, or record a specific no-impact reason with the docs.check workflow.',
  noImpactRejectedContract:
    'No-impact is not accepted for a contract requirement. Publish the page instead.',
  noImpactRejectedReason:
    'No-impact reason is too generic. Say what changed and why the page it would affect stays accurate.',
  missingCountsAsImpact:
    'No page covers this path yet. Missing documentation is impact, not an exemption.',
  incompleteFields:
    'Page is missing fields required at depth {depth} ({n}). Fill them with the docs.write workflow.',
  checkFirst:
    'Run the docs.check workflow with the paths you changed before projects_session end; it lists what to document.',
  briefHeading: 'Docs you must publish',
  briefNone:
    'No docs requirements are predicted from the scope paths. Still run the docs.check workflow on the paths you change.',
  briefFooter:
    'Predicted from scope paths; the docs.check workflow on your actual changes is authoritative.',
  requirementNotRequired: 'Docs: nothing required.',
  requirementMissing:
    'Docs: {n} pages required at depth {depth}. Next: the docs.check workflow with your changed paths.',
  requirementPending:
    'Docs: {n} pages are missing required fields. Next: the docs.write workflow for {unitKeys}.',
  requirementSatisfied: 'Docs: nothing open.',
  openWarning:
    'Documentation is still open. Run the docs.check workflow with your changed paths and resolve each requirement before you finish.',
  reportSectionHeading: 'Documentation',
  reportSectionAdded: 'Added by 876 from what this session published.',
  reportSectionEmpty:
    'Nothing was published and no no-impact reason was recorded.',
} as const

/** Reasons that say nothing; rejected for no-impact. */
export const DOCS_GENERIC_NO_IMPACT =
  /^(?:n\/?a|none|no(?:ne)?\s*(?:docs?\s*)?impact|not\s+(?:needed|applicable|required)|minor(?:\s+change)?|small\s+change|refactor(?:ing)?|cleanup|internal(?:\s+change)?|trivial|tests?\s+only|wip|ok)\.?$/i

export const DOCS_NO_IMPACT_MIN_LENGTH = 30
