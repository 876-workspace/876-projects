/**
 * Screenshot fixtures F1–F4 for the Stripe-style documentation acceptance
 * specs (plans/stripe-style-documentation/fixtures/screenshot-fixtures.md).
 *
 * These are the stored shapes of pages written before the write-time checks
 * existed. F1's title ("GET /api/delivery/fleet") is refused by the `docs.write` workflow
 * today (DW-06e), so they cannot be seeded through the `docs.write` workflow: load them
 * into a throwaway Project in a scratch database. Never into live data.
 *
 * The spec reads where each fixture was loaded from the environment:
 *
 * - DOCS_E2E_BASE_URL       the running app, for example http://127.0.0.1:3000
 * - DOCS_E2E_PROJECT_ID     the scratch Project holding the fixtures
 * - DOCS_E2E_READER_STATE   Playwright storage state of a member without docs.maintain
 * - DOCS_E2E_MAINTAINER_STATE storage state of a member with docs.maintain
 * - DOCS_E2E_API_DOCS_URL (optional) the Projects API docs base for the
 *   fixture Project, `<api>/v1/organizations/<org>/projects/<project>/docs`
 * - DOCS_E2E_READER_TOKEN (optional) a bearer token of the reader, for the
 *   page JSON assertion
 */

export const DOCS_E2E = {
  baseUrl: process.env.DOCS_E2E_BASE_URL ?? '',
  projectId: process.env.DOCS_E2E_PROJECT_ID ?? '',
  readerState: process.env.DOCS_E2E_READER_STATE ?? '',
  maintainerState: process.env.DOCS_E2E_MAINTAINER_STATE ?? '',
  apiDocsUrl: process.env.DOCS_E2E_API_DOCS_URL ?? '',
  readerToken: process.env.DOCS_E2E_READER_TOKEN ?? '',
}

/**
 * The fixture Project's work description. The Docs landing page must not show
 * it (D03). Set it on the scratch Project when loading the fixtures.
 */
export const DOCS_E2E_PROJECT_DESCRIPTION =
  'Fixture work description: ship the fleet dashboard this cycle.'

export const DOCS_E2E_READY =
  !!DOCS_E2E.baseUrl &&
  !!DOCS_E2E.projectId &&
  !!DOCS_E2E.readerState &&
  !!DOCS_E2E.maintainerState

/** Plan §8 widths, deviceScaleFactor 1. */
export const WIDTHS = [1440, 1280, 1024, 768, 390] as const
export const THEMES = ['light', 'dark'] as const

export const SCREENSHOT_DIR =
  'plans/stripe-style-documentation/reports/screenshots'

const fieldsSection = (fields: Record<string, unknown>) => ({
  key: 'fields',
  title: 'Structured fields',
  bodyMarkdown: `\`\`\`json\n${JSON.stringify(fields, null, 2)}\n\`\`\``,
})

/** F1: the fleet endpoint page (a Next.js route). */
export const F1_FLEET = {
  key: 'endpoint/api-delivery-fleet',
  unitKind: 'endpoint',
  unitKey: 'endpoint:./api/delivery/fleet',
  unitStatus: 'draft',
  title: 'GET /api/delivery/fleet',
  summary:
    'Next.js BFF endpoint returning organization fleet machine status, protected rules, suspended routes, and account quota state.',
  sections: [
    fieldsSection({
      method: 'GET',
      path: '/api/delivery/fleet',
      auth: 'Authenticated Next.js API session verified via requireApiAccess in src/lib/auth/api-permission.ts.',
      permissions: [
        'module:delivery',
        'permission:delivery.view',
        'feature:projects-agents',
      ],
      dataScope:
        "Scoped to the authenticated caller's single organization (auth.orgId), optionally narrowed to one machine via ?machine.",
      examples: [
        {
          language: 'curl',
          code: "curl -i 'http://localhost:3000/api/delivery/fleet'",
        },
      ],
    }),
    {
      key: 'request',
      title: 'Request',
      bodyMarkdown:
        '`GET /api/delivery/fleet` accepts an optional `machine` query parameter (`z.strictObject({ machine: z.string().min(1).optional() })`) and forwards the request abort signal (`request.signal`) to `projects.delivery.fleet.retrieve(auth.orgId, …)`.',
    },
  ],
  /** What the reader must never see on this page. */
  readerMustNotShow: ['localhost', 'z.strictObject', 'module:delivery'],
} as const

/** F2: one page covering three sign-in operations. */
export const F2_SIGN_IN = {
  key: 'endpoint/sign-in-methods',
  unitKind: 'endpoint',
  unitKey: 'endpoint:apps/api/auth',
  unitStatus: 'draft',
  title: 'Sign-in methods and OIDC sign-in endpoints',
  summary:
    'GET /v1/auth/methods lists enabled sign-in methods; POST /v1/auth/oidc/begin and /complete run OIDC.',
  sections: [
    fieldsSection({
      operations: [
        { method: 'GET', path: '/v1/auth/methods' },
        { method: 'POST', path: '/v1/auth/oidc/begin' },
        { method: 'POST', path: '/v1/auth/oidc/complete' },
      ],
    }),
  ],
  anchors: [
    'op-get-v1-auth-methods',
    'op-post-v1-auth-oidc-begin',
    'op-post-v1-auth-oidc-complete',
  ],
} as const

/** F3: the business rule "Execution rule evaluator". */
export const F3_RULE = {
  key: 'business-rule/execution-rule-evaluator',
  unitKind: 'business-rule',
  unitKey: 'business-rule:apps/api/execution-rule-evaluator',
  unitStatus: 'draft',
  title: 'Execution rule evaluator',
  summary: 'Decides whether an agent may start an execution.',
  sections: [
    fieldsSection({
      status: 'observed',
      rule: 'An execution runs only when no protected rule blocks its route.',
      triggers: ['An agent starts an execution'],
      inputs: [{ name: 'route', type: 'string' }],
      outcome: 'The execution starts or is refused with a reason.',
      edgeCases: [
        {
          case: 'The route is suspended',
          behaviour: 'Refused',
          recovery: 'Resume the route',
        },
      ],
      enforcedAt: [
        'apps/api/src/modules/delivery/delivery.execution-policy.ts#evaluate',
      ],
      openQuestions: ['Should a paused machine count as suspended?'],
    }),
  ],
} as const

/** F4: the API reference set as the owner saw it, and what must replace it. */
export const F4_API_REFERENCE = {
  setPath: 'sets/api-reference',
  before: [
    'GET /api/delivery/fleet',
    'Sign-in methods and OIDC sign-in endpoints',
    'POST extension job and extension router mounts',
    'MCP tools/call (JSON-RPC tool handler)',
    'GET guidance version',
    'Delivery HTTP Router and Controller',
  ],
  forbiddenGroupTitles: ['API', 'AUTH', 'INTERNAL', 'MCP', 'ORGANIZATIONS'],
  expectedLabels: ['Retrieve the guidance version'],
} as const

/** Reader-forbidden text for the access rows (plan §8, D04). */
export const READER_FORBIDDEN_TEXT = [
  'Not yet checked against the code',
  'Rule observed in code',
  'Needs attention',
  'Incomplete',
  'Awaiting approval',
  'Should a paused machine count as suspended?',
]

export const READER_FORBIDDEN_JSON = [
  'openQuestions',
  'possiblyStale',
  'provenance',
  '"status":"observed"',
]

export function docsUrl(path: string) {
  return `/projects/${DOCS_E2E.projectId}/docs/${path}`
}
