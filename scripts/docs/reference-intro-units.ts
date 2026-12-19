/**
 * Introduction, set-up and feature pages for the references written in
 * Phase 14, each fact read from the file named in its sources. Endpoint,
 * method and error pages come from `build-reference-units.ts`.
 */
import type { DocsWriteUnitsInput } from '@876/projects/contracts'

type Unit = DocsWriteUnitsInput['units'][number]

const PROJECTS_INTRO: Unit[] = [
  {
    unitKey: 'concept:apps/api/how-the-projects-api-works',
    kind: 'concept',
    title: 'How the Projects API works',
    summary:
      'What every Projects API request shares: paths, credentials, the response envelope, lists, request IDs and client versions.',
    fields: {
      definition:
        'The Projects API is an HTTP JSON API. Routes start with /v1, and most name the organization and project in the path.',
      invariants: [
        'Every response body is an envelope with data and error; exactly one of them is null.',
        'Every response carries an x-request-id header.',
      ],
      relationships: [
        'The @876/projects SDK, the eight76 CLI and the 876 MCP server call this API.',
      ],
    },
    sections: [
      {
        heading: 'Definition',
        markdown:
          'The Projects API is an HTTP JSON API. Routes start with `/v1`, and most name the organization and the project in the path, as in `/v1/organizations/:organizationId/projects/:projectId/docs/pages`.',
      },
      {
        heading: 'Authentication',
        markdown: [
          'Each route accepts one or more of these credentials:',
          '- A 876 service credential in the `x-876-service-token` or `x-876-api-key` header.',
          '- A worker delegation token as `Authorization: Bearer pjdt_…`. It reaches only the routes and projects its grant allows.',
          "- A signed-in person's session, on routes that accept sessions.",
          'Each endpoint page names the credentials its route accepts.',
        ].join('\n'),
      },
      {
        heading: 'Requests and responses',
        markdown: [
          'A successful response returns the result in `data` with `error` set to null. A failure sets `data` to null and returns the error:',
          '```json\n{ "data": null, "error": { "code": "projects/project-not-found", "message": "Project not found." } }\n```',
          "The HTTP status comes from the error code's registered status. Some errors add a `param` naming the field at fault.",
        ].join('\n\n'),
      },
      {
        heading: 'Pagination',
        markdown:
          'A list response returns a list object in `data`: `object` is `"list"`, with `data`, `has_more`, `total_count` and `url`. Routes that page accept `limit` and `startingAfter` where their endpoint page lists them.',
      },
      {
        heading: 'Idempotency',
        markdown:
          'No Projects API route reads an `Idempotency-Key` header. Writes that must not repeat take a caller-chosen key in their body, such as the `batchId` of a documentation write.',
      },
      {
        heading: 'Request IDs',
        markdown:
          'Send `x-request-id` to name a request. When it is missing the API makes one in the form `req_<id>`. The response returns the ID in the same header, and it appears in the service logs.',
      },
      {
        heading: 'Versioning',
        markdown:
          'The version is the `/v1` path prefix. Agent clients send their name and version in client headers; a client older than the supported minimum receives `projects/client-outdated`, and responses report the minimum in `x-projects-min-client-version`.',
      },
      {
        heading: 'SDKs',
        markdown:
          'The `@876/projects` TypeScript SDK wraps the API: `createProjectsClient({ baseUrl, credential })` returns a client with one resource per area. The `eight76` CLI and the 876 MCP server use the same SDK.',
      },
    ],
    sources: [
      { path: 'apps/api/src/http/result.ts', symbol: 'sendProjectsResult' },
      {
        path: 'apps/api/src/http/middleware/request-context.ts',
        symbol: 'requestContext',
      },
      {
        path: 'apps/api/src/http/middleware/client-compatibility.ts',
        symbol: 'clientCompatibility',
      },
      {
        path: 'apps/api/src/http/internal-auth.ts',
        symbol: 'requireInternalKey',
      },
      {
        path: 'apps/api/src/http/session-auth.ts',
        symbol: 'requireInternalKeyOrSession',
      },
      { path: 'sdk/src/list-schema.ts', symbol: 'createListSchema' },
      {
        path: 'sdk/src/shared/core/service-auth/claims.ts',
        symbol: 'SERVICE_TOKEN_HEADER',
      },
      { path: 'sdk/src/client.ts', symbol: 'createProjectsClient' },
    ],
    confidence: 'observed',
  },
  {
    unitKey: 'how-to:sdk/set-up-the-projects-sdk',
    kind: 'how-to',
    title: 'Set up the Projects SDK',
    summary:
      'Create a Projects API client with @876/projects, pass a service credential, and read results from the data and error envelope.',
    fields: {
      goal: 'Call the Projects API from server code with the @876/projects SDK.',
      prerequisites: [
        'A 876 service credential for the Projects API. It must stay on the server.',
      ],
      steps: [
        'Import createProjectsClient from @876/projects.',
        'Create the client with baseUrl and credential.',
        'Call a resource method and check error before reading data.',
      ],
    },
    sections: [
      {
        heading: 'Before you begin',
        markdown:
          'You need a 876 service credential for the Projects API. Keep it in server code: the client sends it on every request.',
      },
      {
        heading: 'Steps',
        markdown: [
          '1. Create the client:',
          "```ts\nimport { createProjectsClient } from '@876/projects'\n\nconst projects = createProjectsClient({\n  baseUrl: process.env.PROJECTS_API_URL!,\n  credential: <YOUR_SERVICE_CREDENTIAL>,\n})\n```",
          '2. Call a method. Every method returns `{ data, error }` and does not throw for API errors:',
          "```ts\nconst result = await projects.docs.publications.list(organizationId, 'PROJ')\nif (result.error) throw new Error(result.error.message)\nconsole.log(result.data.data)\n```",
        ].join('\n\n'),
      },
      {
        heading: 'Configuration',
        markdown:
          'Client options: `baseUrl` (required), `credential`, `fetch` for a custom runtime, `requestId` sent as `x-request-id`, `agentSessionId`, `client` to name the calling app, and `signal` to cancel requests.',
      },
      {
        heading: 'When something goes wrong',
        markdown:
          "An API failure arrives in `error` with `code` and `message`; branch on `code`, which is listed in the error reference. The response schema is checked as it arrives, so a body that does not match the SDK's types also comes back as an error.",
      },
      {
        heading: 'TypeScript support',
        markdown:
          'The SDK is written in TypeScript and exports the request and response types, such as `DocsPublicationList` from `@876/projects/contracts`.',
      },
    ],
    sources: [
      { path: 'sdk/src/client.ts', symbol: 'createProjectsClient' },
      { path: 'sdk/src/types.ts', symbol: 'ClientOptions' },
      { path: 'sdk/src/request.ts', symbol: 'request' },
    ],
    confidence: 'observed',
  },
]

/** Projects documents its own Docs module (Phase 14 step 4). */
const PROJECTS_DOCS_FEATURES: Unit[] = [
  {
    unitKey: 'feature:apps/api/documentation-publications',
    kind: 'feature',
    title: 'Documentation publications',
    summary:
      'A project keeps its documentation as publications: typed books of pages such as the API, SDK and error references.',
    fields: {
      purpose:
        "Group a project's documentation pages into typed books, so readers find the API, SDK and error references and the guides apart.",
      actors: [
        'People who read or maintain Docs',
        'Agents that write documentation',
      ],
      behaviour: [
        'Each page belongs to exactly one publication, chosen by its page kind.',
        'A publication has a kind, title, slug, optional subject entity, visibility and profile.',
        'Writing a reference page creates its publication when it does not exist yet.',
      ],
      effects: [
        "Pages appear under their publication on the project's Docs tab.",
      ],
    },
    sections: [
      {
        heading: 'In plain words',
        markdown:
          "A project's documentation is a set of publications. Each one is a typed book of pages: the API reference, the SDK reference, the error reference, guides and the other kinds.",
      },
      {
        heading: 'How it works',
        markdown: [
          '- Every page belongs to exactly one publication, picked from its page kind: endpoint pages join the API reference, SDK method and type pages the SDK reference, error pages the error reference.',
          '- A publication records its kind, title, slug, an optional subject (the SDK package or API service it documents), visibility and profile.',
          '- When a documentation write adds a reference page and the publication is missing, the write creates it.',
        ].join('\n'),
      },
      {
        heading: 'Check it works',
        markdown:
          'List the publications with `GET /v1/organizations/:organizationId/projects/:projectId/docs/publications` or `eight76 docs list --project <key>`.',
      },
    ],
    sources: [
      {
        path: 'apps/api/src/modules/docs/docs.publications.ts',
        symbol: 'listPublications',
      },
      { path: 'apps/api/prisma/schema/docs.prisma', symbol: 'DocsPublication' },
      { path: 'sdk/src/docs-templates.ts', symbol: 'DOCS_SETS' },
    ],
    confidence: 'observed',
  },
  {
    unitKey: 'feature:apps/api/documentation-policy',
    kind: 'feature',
    title: 'Documentation policy',
    summary:
      "Organizations set documentation enforcement and scope; projects override within the organization's floor.",
    fields: {
      purpose:
        "Decide how strictly a project's changes must come with documentation.",
      actors: ['Organization admins', 'Project editors'],
      options: [
        {
          name: 'enforcement',
          values: ['disabled', 'advisory', 'required', 'strict'],
          effect:
            'Whether missing documentation is ignored, reported, holds Issue completion, or also fails the pull request check.',
        },
      ],
      businessRules: [
        'A project setting cannot go below the organization floor.',
      ],
    },
    sections: [
      {
        heading: 'In plain words',
        markdown:
          'The documentation policy says how strictly changes must come with documentation. The organization sets defaults and a floor; each project can override them within that floor.',
      },
      {
        heading: 'Options',
        markdown:
          'Enforcement is `disabled`, `advisory`, `required` or `strict`. Under `required` a public contract changed without a documentation draft holds Issue completion; `strict` also fails the pull request docs status. The merged code stays merged either way.',
      },
      {
        heading: 'Rules',
        markdown:
          "A project override below the organization floor is refused. Someone who maintains Docs can record an exception that releases a Run's completion hold.",
      },
      {
        heading: 'Check it works',
        markdown:
          'Read the policy in force with `GET /v1/organizations/:organizationId/projects/:projectId/docs/policy/effective`; each field names whether it came from the organization or the project.',
      },
    ],
    sources: [
      {
        path: 'apps/api/src/modules/docs/docs.policy.ts',
        symbol: 'resolveDocsPolicy',
      },
      {
        path: 'apps/api/src/modules/docs/docs.duties.ts',
        symbol: 'docsCheckStatus',
      },
      {
        path: 'sdk/src/types/docs-policy.ts',
        symbol: 'docsEffectivePolicySchema',
      },
    ],
    confidence: 'observed',
  },
  {
    unitKey: 'feature:mcp/source-discovery',
    kind: 'feature',
    title: 'Source discovery',
    summary:
      "Discovery reads a repository on the agent's machine and lists its public contracts: endpoints, SDK methods, types and error codes.",
    fields: {
      purpose:
        'Find every public contract in a repository, so documentation can be checked against what the code exposes.',
      actors: ['Agents', 'Maintainers running pnpm docs:discover'],
      behaviour: [
        'Adapters read Express routes, Next.js routes, TypeScript SDK exports, OpenAPI files and error registries.',
        'Each contract gets one key, the same key its documentation page uses.',
        'Discovery runs locally with no server, credentials or model calls.',
      ],
      limits: [
        'Files over 512 KB and repositories over 4000 files are not read.',
      ],
    },
    sections: [
      {
        heading: 'In plain words',
        markdown:
          "Discovery reads a repository on the agent's machine and lists its public contracts: API endpoints, SDK resources and methods, types and error codes.",
      },
      {
        heading: 'How it works',
        markdown:
          'Adapters read Express routes, Next.js routes, TypeScript SDK exports, OpenAPI files (FastAPI services export one) and error registries. Each contract gets one key, the same key as its documentation page, and relations such as the endpoint an SDK method calls and the codes an endpoint raises.',
      },
      {
        heading: 'Limits',
        markdown:
          'Files over 512 KB and repositories over 4000 files are not read.',
      },
      {
        heading: 'Check it works',
        markdown:
          'Run it on a repository and read the counts it prints:\n\n```bash\npnpm docs:discover . --out discovery.json\n```',
      },
    ],
    sources: [
      { path: 'mcp/src/discovery/index.ts', symbol: 'runDiscovery' },
      {
        path: 'mcp/src/discovery/shared.ts',
        symbol: 'MAX_DISCOVERY_FILE_BYTES',
      },
      { path: 'mcp/src/scripts/docs-discover.ts', symbol: 'main' },
    ],
    confidence: 'observed',
  },
  {
    unitKey: 'feature:apps/api/documentation-check',
    kind: 'feature',
    title: 'Documentation check',
    summary:
      'The docs check names the documentation a change needs: each contract it touches, the action, the publication and the template.',
    fields: {
      purpose:
        'Tell the person or agent making a change exactly which documentation pages to write or update.',
      actors: [
        'Agents implementing a change',
        'People running eight76 docs check --changed',
      ],
      behaviour: [
        'Changed paths are matched to the contracts discovery found in them.',
        'Each affected contract gets a required change: create, update or verify, with its publication and template.',
        'Gaps outside the change are counted but never block it.',
      ],
    },
    sections: [
      {
        heading: 'In plain words',
        markdown:
          'The docs check takes the paths a change touches and names the documentation it needs: each contract affected, whether its page must be created, updated or verified, the publication it belongs to and the template to follow.',
      },
      {
        heading: 'How it works',
        markdown:
          'Changed paths are matched to the contracts discovery found in them. A changed SDK method also needs its endpoint, its types and any new error codes documented. Gaps elsewhere in the project are counted and listed but do not block the change.',
      },
      {
        heading: 'When it fails',
        markdown:
          'Under `required` or `strict` enforcement, completion of the Issue waits until each required change has a draft or someone who maintains Docs records an exception.',
      },
      {
        heading: 'Check it works',
        markdown:
          'From a branch with changes:\n\n```bash\neight76 docs check --changed\n```',
      },
    ],
    sources: [
      {
        path: 'apps/api/src/modules/docs/docs.requirements.entities.ts',
        symbol: 'entityCheck',
      },
      { path: 'apps/api/src/modules/docs/docs.units.ts', symbol: 'checkUnits' },
      { path: 'cli/src/docs-commands.ts', symbol: 'commandDocs' },
    ],
    confidence: 'observed',
  },
]

const STORAGE_INTRO: Unit[] = [
  {
    unitKey: 'concept:apps/storage-api/how-the-storage-api-works',
    kind: 'concept',
    title: 'How the Storage API works',
    summary:
      'What every Storage API request shares: the service token, the error envelope, list objects and request IDs.',
    fields: {
      definition:
        'The Storage API is a FastAPI service that owns upload sessions, object verification, file metadata, read URLs and deletion.',
      invariants: ['Routes under /v1 need a 876 service token.'],
      relationships: ['The @876/storage SDK calls this API.'],
    },
    sections: [
      {
        heading: 'Definition',
        markdown:
          'The Storage API owns upload sessions, object verification, file metadata, read URLs and deletion. Its routes start with `/v1`.',
      },
      {
        heading: 'Authentication',
        markdown:
          "Routes under `/v1` need a 876 service token in the `x-876-service-token` header. The token's scopes decide which routes it reaches; administration routes need the operator or job scopes.",
      },
      {
        heading: 'Errors',
        markdown:
          'A failure returns the HTTP status registered for its code and this body:\n\n```json\n{ "error": { "code": "storage/file-not-found", "message": "The file was not found." } }\n```',
      },
      {
        heading: 'Pagination',
        markdown:
          'List routes return a list object: `object` is `"list"`, with `data`, `has_more`, `url` and `total_count`.',
      },
      {
        heading: 'Request IDs',
        markdown:
          'Send `x-request-id` to name a request; the API makes one when it is missing and returns it in the same response header.',
      },
      {
        heading: 'Versioning',
        markdown: 'The version is the `/v1` path prefix.',
      },
      {
        heading: 'SDKs',
        markdown:
          'The `@876/storage` TypeScript SDK wraps the API for server code: `createStorageClient({ credential })`.',
      },
    ],
    sources: [
      { path: 'apps/storage-api/core/openapi.py', symbol: 'setup_openapi' },
      { path: 'apps/storage-api/core/responses.py', symbol: 'ErrorEnvelope' },
      {
        path: 'apps/storage-api/core/middleware.py',
        symbol: 'RequestLoggingMiddleware',
      },
      {
        path: 'apps/storage-api/core/security.py',
        symbol: 'require_platform_manage',
      },
      { path: 'apps/storage-api/api/v1.py', symbol: 'router' },
    ],
    confidence: 'observed',
  },
  {
    unitKey: 'how-to:packages/storage/set-up-the-storage-sdk',
    kind: 'how-to',
    title: 'Set up the Storage SDK',
    summary:
      'Create a Storage API client with @876/storage and a 876 service credential from server code.',
    fields: {
      goal: 'Call the Storage API from server code with the @876/storage SDK.',
      prerequisites: [
        'A 876 service credential. It must never reach browser code.',
      ],
      steps: [
        'Import createStorageClient from @876/storage.',
        'Create the client with your credential and, if needed, baseUrl.',
      ],
    },
    sections: [
      {
        heading: 'Before you begin',
        markdown:
          'You need a 876 service credential. It must never reach browser code.',
      },
      {
        heading: 'Steps',
        markdown:
          "```ts\nimport { createStorageClient } from '@876/storage'\n\nconst storage = createStorageClient({ credential: <YOUR_SERVICE_CREDENTIAL> })\nconst file = await storage.files.retrieve(fileId)\n```",
      },
      {
        heading: 'Configuration',
        markdown:
          '`baseUrl` defaults to `STORAGE_API_URL`, then `http://localhost:4005`. `requestId` is forwarded as `x-request-id`, and `fetch` replaces the fetch implementation for tests or other runtimes.',
      },
    ],
    sources: [
      { path: 'packages/storage/src/client.ts', symbol: 'createStorageClient' },
      {
        path: 'packages/storage/src/types/common.ts',
        symbol: 'StorageClientOptions',
      },
    ],
    confidence: 'observed',
  },
]

const BILLING_INTRO: Unit[] = [
  {
    unitKey: 'concept:apps/billing-api/how-the-billing-api-works',
    kind: 'concept',
    title: 'How the Billing API works',
    summary:
      'What every Billing API request shares: the base path, credentials, the error envelope, cursor pages, idempotency keys and request IDs.',
    fields: {
      definition:
        'The Billing API owns Billing data, financial business rules, provider integrations and versioned HTTP contracts.',
      invariants: [
        'A failed response has data set to null and an error object.',
        'Paths are served under /api/v1.',
      ],
      relationships: ['The @876/billing SDK calls this API.'],
    },
    sections: [
      {
        heading: 'Base URL',
        markdown:
          'The OpenAPI contract serves every path under `/api/v1` on the Billing API origin.',
      },
      {
        heading: 'Authentication',
        markdown: [
          'Each operation names the credentials it accepts:',
          '- A delegated 876 access token for an active Billing organization member (OAuth).',
          '- An app API key in `x-876-api-key`.',
          '- An internal service key in `x-internal-key`.',
          '- The scheduler key in `x-scheduler-key`.',
          'Each endpoint page names the permission and modules the operation needs.',
        ].join('\n'),
      },
      {
        heading: 'Errors',
        markdown:
          'A failure returns `data` set to null and an error with a stable `code`, a client-safe `message`, and `details` when field validation fails:\n\n```json\n{ "data": null, "error": { "code": "customer/not-found", "message": "Customer not found." } }\n```',
      },
      {
        heading: 'Pagination',
        markdown:
          'List operations page with keyset cursors: `cursor` returns records after an identifier, `beforeCursor` before one, and `limit` sets the page size (default 50, at most 100 where the operation says so).',
      },
      {
        heading: 'Idempotency',
        markdown:
          'Commands that must not repeat read an `Idempotency-Key` header of 1 to 255 characters; leaving it out returns `billing/idempotency-key-required`.',
      },
      {
        heading: 'Request IDs',
        markdown:
          'Responses carry an `x-request-id` header for log correlation.',
      },
      {
        heading: 'SDKs',
        markdown:
          'The `@876/billing` TypeScript SDK wraps the API: `createBillingSessionClient()` for a signed-in member.',
      },
    ],
    sources: [
      { path: 'apps/billing-api/contracts/v1/openapi.json', symbol: 'servers' },
      {
        path: 'apps/billing-api/src/http/envelope.ts',
        symbol: 'errorEnvelopeSchema',
      },
      {
        path: 'apps/billing-api/src/http/command-idempotency.ts',
        symbol: 'commandIdempotency',
      },
      {
        path: 'apps/billing-api/src/http/middleware/request-context.ts',
        symbol: 'requestContext',
      },
    ],
    confidence: 'observed',
  },
  {
    unitKey: 'how-to:packages/billing/set-up-the-billing-sdk',
    kind: 'how-to',
    title: 'Set up the Billing SDK',
    summary:
      'Create a Billing API client with @876/billing for a signed-in member, with a delegated access token and organization.',
    fields: {
      goal: 'Call the Billing API with the @876/billing SDK.',
      prerequisites: [
        'A short-lived delegated 876 access token when calling the standalone API.',
      ],
      steps: [
        'Import createBillingSessionClient from @876/billing.',
        'Pass accessToken or getAccessToken and organizationId.',
      ],
    },
    sections: [
      {
        heading: 'Before you begin',
        markdown:
          'Calling the standalone Billing API needs a short-lived delegated 876 access token for the member.',
      },
      {
        heading: 'Steps',
        markdown:
          "```ts\nimport { createBillingSessionClient } from '@876/billing'\n\nconst billing = createBillingSessionClient({\n  getAccessToken: () => session.accessToken,\n  organizationId,\n})\n```",
      },
      {
        heading: 'Configuration',
        markdown:
          "`baseUrl` defaults to the same origin in a browser and port 4004 on the server. `getAccessToken` runs for each request and wins over `accessToken`. `organizationId` picks the Core organization's Billing workspace. `credentials` sets the fetch credentials mode for same-origin gateways, and `fetch` replaces the fetch implementation.",
      },
    ],
    sources: [
      {
        path: 'packages/billing/src/client.ts',
        symbol: 'createBillingSessionClient',
      },
      { path: 'packages/billing/src/types/common.ts', symbol: 'ClientOptions' },
    ],
    confidence: 'observed',
  },
]

/**
 * Topic sections go under the page kind's own headings (DW-11), each topic
 * kept as a third-level heading inside them.
 */
const PLACEMENT: Record<string, Record<string, string>> = {
  concept: { SDKs: 'Relationships', '*': 'Invariants' },
  'how-to': {
    Configuration: 'Steps',
    'TypeScript support': 'See also',
    '*': 'Steps',
  },
}
const OWN_HEADINGS: Record<string, string[]> = {
  concept: ['Definition', 'Invariants', 'Relationships', 'Examples'],
  'how-to': [
    'Before you begin',
    'Steps',
    'What happens next',
    'When something goes wrong',
    'Test it',
    'See also',
  ],
}

function placeSections(unit: Unit): Unit {
  const own = OWN_HEADINGS[unit.kind]
  const placement = PLACEMENT[unit.kind]
  if (!own || !placement) return unit
  const merged = new Map<string, string[]>()
  for (const section of unit.sections) {
    const target = own.includes(section.heading)
      ? section.heading
      : (placement[section.heading] ?? placement['*']!)
    const body = own.includes(section.heading)
      ? section.markdown
      : `### ${section.heading}\n\n${section.markdown}`
    merged.set(target, [...(merged.get(target) ?? []), body])
  }
  return {
    ...unit,
    sections: own
      .filter((heading) => merged.has(heading))
      .map((heading) => ({
        heading,
        markdown: merged.get(heading)!.join('\n\n'),
      })),
  }
}

export function introUnits(service: 'projects' | 'storage' | 'billing'): {
  intro: Unit[]
  features: Unit[]
} {
  const intro =
    service === 'projects'
      ? PROJECTS_INTRO
      : service === 'storage'
        ? STORAGE_INTRO
        : BILLING_INTRO
  return {
    intro: intro.map(placeSections),
    features: service === 'projects' ? PROJECTS_DOCS_FEATURES : [],
  }
}
