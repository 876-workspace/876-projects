/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DocsPageDetail } from '@876/projects/contracts'

import {
  buildDocsPageView,
  docsEndpointExamples,
  docsParameterGroups,
  docsParameterRows,
} from '../docs-page-view.js'
import { docsPageMarkdown } from '../docs-markdown.js'
import {
  DOCS_CODE_LANGUAGE_STORAGE_KEY,
  DocsCodePanel,
} from './docs-code-panel.js'
import { DocsDetail, docsCodeExamples } from './docs-data.js'
import { DocsReference } from './docs-reference.js'

vi.mock('@/lib/clients/projects', () => ({ projects: { docs: {} } }))
vi.mock('./docs-page-actions.js', () => ({ DocsPageActions: () => null }))

afterEach(() => {
  cleanup()
  window.localStorage.clear()
})

function section(key: string, title: string, bodyMarkdown: string, order = 1) {
  return {
    object: 'projects.docs-section',
    id: `sec_${key}`,
    tenantId: 't',
    projectId: 'prj',
    pageId: 'pg_fleet',
    key,
    title,
    order,
    owner: 'authored',
    bodyMarkdown,
    sourceFingerprint: null,
    verifiedRevision: null,
    verifiedAt: null,
    visibility: 'internal',
    version: 1,
    createdAt: 1,
    updatedAt: 1,
  }
}

function pageDetail(
  fields: Record<string, unknown>,
  page: Record<string, unknown>,
  prose: ReturnType<typeof section>[] = []
): DocsPageDetail {
  return {
    object: 'projects.docs-page-detail',
    placement: null,
    approval: { awaiting: false },
    page: {
      id: 'pg_fleet',
      key: 'api/delivery/fleet',
      projectId: 'prj',
      mode: 'reference',
      audience: 'developer',
      visibility: 'internal',
      lifecycle: 'active',
      publishedRevisionId: 'rev_1',
      updatedAt: 1_700_000_000,
      ...page,
    },
    sections: [
      section(
        'fields',
        'Structured fields',
        `\`\`\`json\n${JSON.stringify(fields)}\n\`\`\``,
        0
      ),
      ...prose,
    ],
    parents: [],
  } as unknown as DocsPageDetail
}

// Fixture F1 (plans/stripe-style-documentation/fixtures/screenshot-fixtures.md).
const ZOD_PROSE =
  '`GET /api/delivery/fleet` accepts an optional `machine` query parameter (`z.strictObject({ machine: z.string().min(1).optional() })`) and forwards the request abort signal (`request.signal`) to `projects.delivery.fleet.retrieve(auth.orgId, …)`.'

const FLEET_FIELDS = {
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
  example: "curl -i 'http://localhost:3000/api/delivery/fleet'",
}

const FLEET_PAGE = {
  title: 'GET /api/delivery/fleet',
  summary:
    'Next.js BFF endpoint returning organization fleet machine status, protected rules, suspended routes, and account quota state.',
}

const FLEET_UNIT = {
  kind: 'endpoint' as const,
  unitKey: 'endpoint:GET:/api/delivery/fleet',
  status: 'draft' as const,
}

const fleet = (fields: Record<string, unknown> = {}) =>
  pageDetail({ ...FLEET_FIELDS, ...fields }, FLEET_PAGE, [
    section('request', 'Request', ZOD_PROSE),
  ])

// F1b: the same page with structured params.
const MACHINE_PARAM = {
  name: 'machine',
  in: 'query',
  type: 'string',
  required: false,
  description: 'Only return this machine.',
}

describe('endpoint article (D10)', () => {
  it('shows the fleet page’s machine row (string, optional, one sentence) and no Zod text in the article', () => {
    const { container } = render(
      <DocsDetail
        detail={fleet({ params: [MACHINE_PARAM] })}
        unit={FLEET_UNIT}
      />
    )
    const article = container.querySelector('article')!
    const parameters = within(article).getByTestId('docs-parameters')
    expect(
      within(parameters).getByRole('heading', { name: 'Query' })
    ).toBeInTheDocument()
    const row = parameters.querySelector('[data-parameter="machine"]')!
    expect(row).toHaveTextContent('machine')
    expect(row).toHaveTextContent('string')
    expect(row).toHaveTextContent('Optional')
    expect(row).toHaveTextContent('Only return this machine.')
    // The legacy prose is kept, closed, in How it's built; not in the flow.
    const built = within(article).getByTestId('docs-how-its-built')
    expect(built).not.toHaveAttribute('open')
    expect(built).toHaveTextContent('z.strictObject')
    const flow = [...article.querySelectorAll('section')].filter(
      (node) => !built.contains(node)
    )
    for (const node of flow) expect(node.textContent).not.toContain('z.')
  })

  it('keeps the fleet page’s stored Zod prose unchanged, closed in How it’s built, when it has no structured params (D02, D05)', () => {
    const { container } = render(
      <DocsDetail detail={fleet()} unit={FLEET_UNIT} />
    )
    const article = container.querySelector('article')!
    expect(within(article).queryByTestId('docs-parameters')).toBeNull()
    expect(article.querySelector('section#request')).toBeNull()
    const built = within(article).getByTestId('docs-how-its-built')
    expect(built).not.toHaveAttribute('open')
    const request = built.querySelector<HTMLElement>('section#request-built')!
    expect(
      within(request).getByRole('heading', { name: 'Request' })
    ).toBeInTheDocument()
    expect(request).toHaveTextContent('z.strictObject({ machine:')
  })

  it('puts method and path in a small line under the title, then the summary and the data scope; an auth sentence naming a source file moves to How it’s built', () => {
    const { container } = render(
      <DocsDetail detail={fleet()} unit={FLEET_UNIT} />
    )
    const header = container.querySelector<HTMLElement>('article header')!
    const call = within(header).getByTestId('docs-endpoint-call')
    expect(call).toHaveTextContent('GET/api/delivery/fleet')
    expect(call.tagName).not.toMatch(/^H/)
    const auth = within(header).getByTestId('docs-endpoint-auth')
    expect(auth).not.toHaveTextContent(FLEET_FIELDS.auth)
    expect(auth).toHaveTextContent(FLEET_FIELDS.dataScope)
    expect(
      within(container).getByTestId('docs-how-its-built')
    ).toHaveTextContent(FLEET_FIELDS.auth)
    // Not repeated as fields further down.
    const body = container.querySelector('article > div')!
    expect(body).not.toHaveTextContent('Who can call it')
    const labels = [...body.querySelectorAll('dt')].map((dt) => dt.textContent)
    expect(labels).not.toContain('Method')
    expect(labels).not.toContain('Path')
  })

  it('anchors each operation of a page that covers several (F2)', () => {
    const detail = pageDetail(
      {
        operations: [
          { method: 'GET', path: '/v1/auth/methods' },
          { method: 'POST', path: '/v1/auth/oidc/begin' },
          { method: 'POST', path: '/v1/auth/oidc/complete' },
        ],
      },
      {
        title: 'Sign-in methods and OIDC sign-in endpoints',
        summary:
          'GET /v1/auth/methods lists enabled sign-in methods; POST /v1/auth/oidc/begin and /complete run OIDC.',
      }
    )
    const { container } = render(
      <DocsDetail
        detail={detail}
        unit={{ ...FLEET_UNIT, unitKey: 'endpoint:auth' }}
      />
    )
    for (const id of [
      'op-get-v1-auth-methods',
      'op-post-v1-auth-oidc-begin',
      'op-post-v1-auth-oidc-complete',
    ])
      expect(container.querySelector(`#${id}`)).toBeInTheDocument()
  })

  it('groups Path, Query, Header and Body, with defaults, allowed values and nested children', () => {
    const { groups } = docsParameterGroups({
      params: [
        { name: 'id', in: 'path', type: 'string', required: true },
        {
          name: 'status',
          in: 'query',
          type: 'string',
          default: 'open',
          enum: [
            { value: 'open', meaning: 'Not yet paid.' },
            { value: 'paid', meaning: 'Paid in full.' },
          ],
        },
        { name: 'Idempotency-Key', in: 'header', type: 'string' },
      ],
      requestBody: {
        type: 'object',
        required: ['customer'],
        properties: {
          customer: { type: 'string', description: 'The customer.' },
          address: {
            type: 'object',
            properties: { city: { type: 'string' } },
          },
        },
      },
    })
    expect(groups.map((group) => group.title)).toEqual([
      'Path',
      'Query',
      'Header',
      'Body',
    ])
    const body = groups[3]!.rows
    expect(body.map((row) => [row.name, row.depth, row.required])).toEqual([
      ['customer', 0, true],
      ['address', 0, false],
      ['city', 1, false],
    ])
    const status = groups[1]!.rows[0]!
    expect(status.defaultValue).toBe('open')
    expect(status.values).toEqual([
      { value: 'open', meaning: 'Not yet paid.' },
      { value: 'paid', meaning: 'Paid in full.' },
    ])

    render(
      <DocsDetail
        detail={pageDetail(
          {
            method: 'GET',
            path: '/v1/invoices',
            params: [
              {
                name: 'status',
                in: 'query',
                type: 'string',
                enum: { open: 'Not yet paid.' },
              },
            ],
            responses: {
              '200': { description: 'A list of invoices.' },
              '401': 'No credential was sent.',
            },
            errors: [
              { code: 'invoices/not-found', when: 'No invoice has this id.' },
              'Plain stored sentence.',
            ],
            sideEffects: ['Sends a webhook event.'],
          },
          { title: 'List all invoices', summary: 'Lists invoices.' }
        )}
        unit={{ ...FLEET_UNIT, unitKey: 'endpoint:GET:/v1/invoices' }}
      />
    )
    expect(screen.getByText('Possible values')).toBeInTheDocument()
    expect(screen.getByText('Not yet paid.')).toBeInTheDocument()
    const returns = screen.getByTestId('docs-returns')
    expect(returns).toHaveTextContent('200A list of invoices.')
    expect(returns).toHaveTextContent('401No credential was sent.')
    const errors = screen.getByTestId('docs-errors')
    expect(errors).toHaveTextContent(
      'invoices/not-foundNo invoice has this id.'
    )
    expect(
      within(errors).getByText('Plain stored sentence.')
    ).toBeInTheDocument()
    expect(screen.getByTestId('docs-side-effects')).toHaveTextContent(
      'Sends a webhook event.'
    )
  })
})

describe('data-model article (D10)', () => {
  it('lists attributes with type, flags, description and each enum value’s meaning, and the stored example on the right', () => {
    const detail = pageDetail(
      {
        name: 'Invoice',
        fields: [
          { name: 'id', type: 'string', description: 'Unique identifier.' },
          {
            name: 'customer',
            type: 'string',
            nullable: true,
            expandable: true,
            description: 'The customer billed.',
          },
          {
            name: 'status',
            type: 'enum',
            values: [{ value: 'draft', meaning: 'Not sent yet.' }],
          },
        ],
        example: { id: 'in_1', status: 'draft' },
      },
      { title: 'The invoice object', summary: 'An invoice.' }
    )
    const unit = {
      kind: 'data-model' as const,
      unitKey: 'data-model:invoice',
      status: 'verified' as const,
    }
    render(<DocsDetail detail={detail} unit={unit} />)
    const attributes = screen.getByTestId('docs-attributes')
    const customer = attributes.querySelector('[data-parameter="customer"]')!
    expect(customer).toHaveTextContent('Nullable')
    expect(customer).toHaveTextContent('Expandable')
    expect(customer).toHaveTextContent('The customer billed.')
    expect(customer).not.toHaveTextContent('Optional')
    expect(attributes).toHaveTextContent('Not sent yet.')
    expect(docsCodeExamples(detail, unit)[0]!.code).toContain('"id": "in_1"')
  })
})

describe('code panel (D08)', () => {
  it('never shows localhost: the fleet example is dropped and a curl from the contract shows the path alone', () => {
    const examples = docsCodeExamples(fleet(), FLEET_UNIT)
    const { container } = render(<DocsCodePanel examples={examples} />)
    expect(container.textContent).not.toMatch(/localhost|127\.0\.0\.1/)
    expect(container.textContent).not.toContain('api.example.com')
    expect(screen.getByTestId('docs-code-request')).toHaveTextContent(
      "curl -X GET '/api/delivery/fleet'"
    )
  })

  it('shows a localhost example only when it is labelled Local development', () => {
    const examples = docsEndpointExamples({ method: 'GET', path: '/v1/x' }, [
      {
        language: 'curl',
        title: 'Local development',
        code: 'curl http://localhost:3000/v1/x',
        method: 'GET',
        path: '/v1/x',
      },
    ])
    render(<DocsCodePanel examples={examples} />)
    expect(screen.getByText('Local development')).toBeInTheDocument()
    expect(screen.getByTestId('docs-code-request')).toHaveTextContent(
      'curl http://localhost:3000/v1/x'
    )
  })

  it('says "No example response yet" with the documented status codes when there is no response example', () => {
    const examples = docsCodeExamples(
      fleet({ responses: { '200': 'The fleet.', '401': 'Signed out.' } }),
      FLEET_UNIT
    )
    render(<DocsCodePanel examples={examples} />)
    const response = screen.getByTestId('docs-code-response')
    expect(response).toHaveTextContent('No example response yet')
    expect(
      within(response).getByRole('list', { name: 'Response status codes' })
    ).toHaveTextContent('200401')
  })

  it('shows a documented response with its own Copy button', () => {
    render(
      <DocsCodePanel
        examples={[
          {
            language: 'curl',
            title: 'Request',
            code: 'curl -X GET /v1/x',
            method: 'GET',
            path: '/v1/x',
            response: '{ "id": "x_1" }',
          },
        ]}
      />
    )
    const response = screen.getByTestId('docs-code-response')
    expect(response).toHaveTextContent('{ "id": "x_1" }')
    expect(response).not.toHaveTextContent('No example response yet')
    expect(screen.getAllByRole('button', { name: 'Copy' })).toHaveLength(2)
  })

  it('has tabs only for languages that have an example', () => {
    const { unmount } = render(
      <DocsCodePanel
        examples={[
          { language: 'curl', title: 'Request', code: 'curl /v1/x' },
          { language: 'TypeScript', title: 'SDK', code: '' },
        ]}
      />
    )
    expect(screen.queryByRole('tablist')).toBeNull()
    unmount()
    render(
      <DocsCodePanel
        examples={[
          { language: 'curl', title: 'Request', code: 'curl /v1/x' },
          { language: 'TypeScript', title: 'SDK', code: 'await x()' },
        ]}
      />
    )
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'curl',
      'TypeScript',
    ])
  })

  it('renders the server HTML without the stored language, so hydration matches', () => {
    window.localStorage.setItem(DOCS_CODE_LANGUAGE_STORAGE_KEY, 'TypeScript')
    const html = renderToString(
      <DocsCodePanel
        examples={[
          { language: 'curl', title: 'Request', code: 'curl /v1/x' },
          { language: 'TypeScript', title: 'SDK', code: 'await x()' },
        ]}
      />
    )
    expect(html).toContain('curl /v1/x')
    expect(html).not.toContain('await x()')
    // After mount the stored choice applies.
    render(
      <DocsCodePanel
        examples={[
          { language: 'curl', title: 'Request', code: 'curl /v1/x' },
          { language: 'TypeScript', title: 'SDK', code: 'await x()' },
        ]}
      />
    )
    expect(screen.getByRole('tab', { name: 'TypeScript' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
  })

  it('uses the path alone for an OpenAPI document without servers, and skips an unlabelled local server', () => {
    const operation = {
      operationId: 'projects-list',
      method: 'get',
      path: '/v1/projects',
      summary: 'List all projects',
    }
    const snapshot = (servers?: unknown[]) => ({
      rendererKey: 'openapi' as const,
      snapshot: {
        title: 'Projects API',
        document: servers ? { servers } : {},
        operations: [operation],
      },
      generatorVersion: '1',
      verifiedSha: 'sha',
    })
    const { container, unmount } = render(
      <DocsReference generated={snapshot()} />
    )
    const right = container.querySelector('[data-column="right"]')!
    expect(right).toHaveTextContent('curl -X GET "/v1/projects"')
    expect(right.textContent).not.toContain('api.example.com')
    unmount()
    const local = render(
      <DocsReference generated={snapshot([{ url: 'http://localhost:4000' }])} />
    )
    expect(local.container.textContent).not.toContain('localhost')
    local.unmount()
    const labelled = render(
      <DocsReference
        generated={snapshot([
          { url: 'http://localhost:4000', description: 'Local development' },
        ])}
      />
    )
    expect(labelled.container).toHaveTextContent('Local development')
    expect(labelled.container).toHaveTextContent(
      'curl -X GET "http://localhost:4000/v1/projects"'
    )
  })
})

describe('view and Markdown', () => {
  it('keeps the lede and the superseded prose in Copy as Markdown', () => {
    const detail = fleet({ params: [MACHINE_PARAM] })
    const view = buildDocsPageView(detail, FLEET_UNIT)
    expect(view.superseded.map((entry) => entry.key)).toEqual(['request'])
    const markdown = docsPageMarkdown(detail, FLEET_UNIT)
    expect(markdown).toContain('`GET /api/delivery/fleet`')
    expect(markdown).toContain(FLEET_FIELDS.auth)
    expect(markdown).toContain('z.strictObject')
  })

  it('bounds parameter rows', () => {
    const rows = docsParameterRows(
      Array.from({ length: 500 }, (_, index) => ({ name: `p${index}` }))
    )
    expect(rows).toHaveLength(200)
  })
})
