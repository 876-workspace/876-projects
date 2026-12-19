/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type {
  DocsEndpointContract,
  DocsPageDetail,
  DocsPublicationPageNode,
} from '@876/projects/contracts'

import { referenceOrder } from '../docs-publications.js'
import { DocsApiIntroduction } from './docs-api-introduction.js'
import { DocsDetail, docsPagePanelExamples } from './docs-data.js'

vi.mock('@/lib/clients/projects', () => ({ projects: { docs: {} } }))
vi.mock('./docs-page-actions.js', () => ({ DocsPageActions: () => null }))

afterEach(cleanup)

const UNIT = {
  kind: 'endpoint' as const,
  unitKey: 'endpoint:services/api/POST /v1/customers',
  status: 'draft' as const,
}

function detail(
  fields: Record<string, unknown>,
  contract: DocsEndpointContract | null = null
): DocsPageDetail {
  return {
    object: 'projects.docs-page-detail',
    placement: null,
    approval: { awaiting: false },
    page: {
      id: 'pg_create',
      key: 'api/customers/create',
      projectId: 'prj',
      title: 'Create a customer',
      summary: 'Creates a customer in the organization.',
      mode: 'reference',
      audience: 'developer',
      visibility: 'internal',
      lifecycle: 'active',
      publishedRevisionId: 'rev_1',
      updatedAt: 1_700_000_000,
    },
    sections: [
      {
        object: 'projects.docs-section',
        id: 'sec_fields',
        tenantId: 't',
        projectId: 'prj',
        pageId: 'pg_create',
        key: 'fields',
        title: 'Structured fields',
        order: 0,
        owner: 'authored',
        bodyMarkdown: `\`\`\`json\n${JSON.stringify(fields)}\n\`\`\``,
        sourceFingerprint: null,
        verifiedRevision: null,
        verifiedAt: null,
        visibility: 'internal',
        version: 1,
        createdAt: 1,
        updatedAt: 1,
      },
    ],
    parents: [],
    contract,
  } as unknown as DocsPageDetail
}

const CONTRACT: DocsEndpointContract = {
  entityKey: UNIT.unitKey,
  raises: [
    { code: 'api/invalid', status: 400, message: 'The request is invalid.' },
    { code: 'api/customer-exists', status: 409, message: null },
  ],
  sdkMethods: [
    {
      key: 'sdk-method:packages/sdk/customers.create',
      name: 'customers.create',
      signature: 'create(body: CustomerCreate): Promise<Customer>',
    },
  ],
}

const FULL = {
  method: 'POST',
  path: '/v1/customers',
  auth: 'Requires an API key with permission to manage customers.',
  params: [
    {
      name: 'email',
      in: 'body',
      type: 'string',
      required: true,
      description: 'The email address of the customer.',
    },
  ],
  responses: { '200': { type: 'object', description: 'The customer.' } },
  errors: ['api/customer-exists: a customer already uses this email.'],
  sideEffects: ['Emits customer.created.'],
  idempotency:
    'Retrying with the same Idempotency-Key returns the first result.',
}

describe('API reference endpoint page (D04)', () => {
  it('renders an endpoint with every field and no gaps, and puts the SDK call on the right', () => {
    const page = detail(FULL, CONTRACT)
    const { container } = render(<DocsDetail detail={page} unit={UNIT} />)
    const article = container.querySelector('article')!
    expect(within(article).getByTestId('docs-endpoint-call')).toHaveTextContent(
      'POST/v1/customers'
    )
    expect(within(article).getByTestId('docs-parameters')).toHaveTextContent(
      'email'
    )
    expect(within(article).queryByTestId('docs-endpoint-gap')).toBeNull()
    // Stored errors win over the discovered list.
    expect(within(article).queryByTestId('docs-endpoint-errors')).toBeNull()
    expect(article).toHaveTextContent('Idempotency-Key')
    const sdk = docsPagePanelExamples(page, UNIT).filter((example) =>
      example.title.startsWith('SDK:')
    )
    expect(sdk).toEqual([
      expect.objectContaining({
        title: 'SDK: customers.create',
        code: expect.stringContaining('create(body: CustomerCreate)'),
      }),
    ])
  })

  it('renders gaps for missing sections, never filler, and links discovered errors to the error reference', () => {
    const { container } = render(
      <DocsDetail
        detail={detail({ method: 'POST', path: '/v1/customers' }, CONTRACT)}
        unit={UNIT}
      />
    )
    const article = container.querySelector('article')!
    const gaps = within(article).getAllByTestId('docs-endpoint-gap')
    expect(gaps).toHaveLength(2)
    for (const gap of gaps) expect(gap).toHaveTextContent('Not documented yet')
    expect(
      within(article).getByRole('heading', { name: 'Parameters' })
    ).toBeInTheDocument()
    expect(
      within(article).getByRole('heading', { name: 'Returns' })
    ).toBeInTheDocument()
    const errors = within(article).getByTestId('docs-endpoint-errors')
    expect(
      within(errors).getByRole('link', { name: 'api/invalid' })
    ).toHaveAttribute(
      'href',
      '/projects/prj/docs/error-reference#api%2Finvalid'
    )
    expect(errors).toHaveTextContent('409')
  })

  it('shows an Errors gap when nothing is stored or discovered', () => {
    const { container } = render(
      <DocsDetail
        detail={detail({ method: 'GET', path: '/v1/customers' })}
        unit={UNIT}
      />
    )
    expect(within(container).getAllByTestId('docs-endpoint-gap')).toHaveLength(
      3
    )
  })
})

describe('resource order (D04)', () => {
  const node = (
    title: string,
    children: DocsPublicationPageNode[] = []
  ): DocsPublicationPageNode =>
    ({
      id: title,
      key: title.toLowerCase().replaceAll(' ', '-'),
      title,
      unitKind: null,
      children,
    }) as unknown as DocsPublicationPageNode

  it('puts the object first, then Create, Retrieve, Update, Delete, List, Search, then the rest', () => {
    const [resource] = referenceOrder([
      node('Customers', [
        node('Search customers'),
        node('List all customers'),
        node('Merge two customers'),
        node('Delete a customer'),
        node('Update a customer'),
        node('The Customer object'),
        node('Retrieve a customer'),
        node('Create a customer'),
      ]),
    ])
    expect(resource!.children.map((child) => child.title)).toEqual([
      'The Customer object',
      'Create a customer',
      'Retrieve a customer',
      'Update a customer',
      'Delete a customer',
      'List all customers',
      'Search customers',
      'Merge two customers',
    ])
  })
})

describe('API introduction (D04)', () => {
  it('shows evidence, and says Not supported or Not documented yet otherwise', () => {
    render(
      <DocsApiIntroduction
        pagesBase="/projects/prj/docs/api-reference"
        sections={[
          {
            key: 'introduction',
            title: 'Introduction',
            status: 'documented',
            facts: ['The CRM API has 2 endpoints.'],
            pageKey: null,
          },
          {
            key: 'authentication',
            title: 'Authentication',
            status: 'not-documented',
            facts: [],
            pageKey: 'api/authentication',
          },
          {
            key: 'webhooks',
            title: 'Webhooks',
            status: 'not-supported',
            facts: [],
            pageKey: null,
          },
        ]}
      />
    )
    const intro = screen.getByTestId('docs-api-introduction')
    expect(intro).toHaveTextContent('The CRM API has 2 endpoints.')
    expect(
      within(intro).getByRole('link', { name: 'Authentication' })
    ).toHaveAttribute(
      'href',
      '/projects/prj/docs/api-reference/api/authentication'
    )
    expect(intro.querySelector('#intro-authentication')).toHaveTextContent(
      'Not documented yet'
    )
    expect(intro.querySelector('#intro-webhooks')).toHaveTextContent(
      'Not supported'
    )
  })
})
