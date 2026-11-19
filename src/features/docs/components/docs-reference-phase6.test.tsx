import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { DocsPageDetail, DocsSection } from '@876/projects/contracts'

import { DocsFollowingCodePanel } from './docs-code-panel.js'
import { DocsLayerProvider } from './docs-layer-context.js'
import {
  DocsReference,
  docsGeneratedCodeExamples,
  hasGeneratedCodeExamples,
} from './docs-reference.js'
import { DocsScrollProvider } from './docs-scroll-context.js'

afterEach(cleanup)

const generated = (
  rendererKey: NonNullable<DocsSection['generated']>['rendererKey'],
  snapshot: unknown
) => ({
  rendererKey,
  snapshot,
  generatorVersion: '1',
  verifiedSha: 'merged-sha',
})

const detailWith = (
  id: string,
  rendererKey: NonNullable<DocsSection['generated']>['rendererKey'],
  snapshot: unknown
) =>
  ({
    sections: [{ id, generated: generated(rendererKey, snapshot) }],
  }) as unknown as DocsPageDetail

describe('Phase 6 generated references feeding continuous components & sticky code panel', () => {
  it('renders OpenAPI resource objects + operations with collapsible children and registers examples with the sticky code panel', () => {
    const snapshot = {
      title: 'Billing API',
      document: {
        servers: [{ url: 'https://api.example.com' }],
        components: {
          schemas: {
            Customer: {
              type: 'object',
              description: 'Billing customer account.',
              required: ['id', 'email'],
              properties: {
                email: {
                  type: 'string',
                  description: 'Primary contact email.',
                },
                id: {
                  type: 'string',
                  description: 'Unique customer identifier.',
                },
                address: {
                  type: 'object',
                  description: 'Billing address.',
                  properties: {
                    city: { type: 'string', description: 'City name.' },
                  },
                },
                internalAuditId: {
                  type: 'string',
                  description: 'Internal trace token.',
                  'x-secondary': true,
                },
              },
            },
          },
        },
      },
      operations: [
        {
          operationId: 'createCustomer',
          method: 'POST',
          path: '/v1/customers',
          summary: 'Create a customer',
          auth: 'Secret API key with customers:write',
          dataScope: 'Current organization',
          parameters: [
            {
              name: 'orgId',
              in: 'path',
              required: true,
              schema: { type: 'string' },
            },
            {
              name: 'expand',
              in: 'query',
              required: false,
              schema: { type: 'string' },
            },
          ],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['email'],
                  properties: {
                    email: { type: 'string', description: 'Customer email.' },
                    metadata: {
                      type: 'object',
                      description: 'Arbitrary key-value pairs.',
                      properties: {
                        tier: { type: 'string', description: 'Plan tier.' },
                      },
                    },
                  },
                },
              },
            },
          },
          responses: {
            '201': {
              description: 'Created customer',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      id: { type: 'string' },
                    },
                  },
                },
              },
            },
          },
          errors: [
            {
              code: 'billing/duplicate-email',
              status: 409,
              trigger: 'Customer email already exists.',
              retryable: false,
            },
          ],
          sideEffects: ['Emits customer.created webhook'],
        },
      ],
    }

    const detail = detailWith('sec_openapi', 'openapi', snapshot)
    expect(hasGeneratedCodeExamples(detail)).toBe(true)
    // With `servers`, OpenAPI renders Introduction first (no code example, D08),
    // whereas without intro/auth the first resource object's JSON sample leads.
    expect(docsGeneratedCodeExamples(detail)).toEqual([])
    const noIntroDetail = detailWith('sec_openapi_no_intro', 'openapi', {
      ...snapshot,
      document: { components: snapshot.document.components },
    })
    expect(docsGeneratedCodeExamples(noIntroDetail).length).toBeGreaterThan(0)

    const { container } = render(
      <DocsScrollProvider initialActiveId="object-Customer">
        <DocsReference generated={generated('openapi', snapshot)} />
        <div data-testid="sticky-aside">
          <DocsFollowingCodePanel fallback={[]} />
        </div>
      </DocsScrollProvider>
    )

    // Resource object renders id first + More attributes + collapsible child
    expect(
      screen.getByRole('heading', { name: 'The Customer object' })
    ).toBeTruthy()
    expect(screen.getByTestId('more-attributes-btn')).toBeTruthy()
    expect(
      container.querySelector('[data-parameter="internalAuditId"]')
    ).toBeNull()
    fireEvent.click(screen.getByTestId('more-attributes-btn'))
    expect(
      container.querySelector('[data-parameter="internalAuditId"]')
    ).toBeTruthy()

    // Operation renders grouped parameters, auth/dataScope, errors, sideEffects
    expect(screen.getAllByText('POST /v1/customers').length).toBeGreaterThan(0)
    expect(screen.getByText('Path')).toBeTruthy()
    expect(screen.getByText('Query')).toBeTruthy()
    expect(
      screen.getByText(/Secret API key with customers:write/)
    ).toBeTruthy()
    expect(screen.getByText('billing/duplicate-email')).toBeTruthy()
    expect(screen.getByText('Emits customer.created webhook')).toBeTruthy()

    // Collapsible nested child parameter opens on click
    const subBtns = screen.getAllByTestId('subfields-btn')
    expect(subBtns.length).toBeGreaterThan(1)
    expect(container.textContent).not.toContain('Plan tier.')
    fireEvent.click(subBtns[subBtns.length - 1]!)
    expect(container.textContent).toContain('Plan tier.')

    // Sticky right code panel receives the active section's examples
    expect(screen.getByTestId('sticky-aside').textContent).toContain(
      'The Customer object'
    )
  })

  it('renders TypeDoc symbols with signature, since, parameters, returns, errors, and sticky code examples', () => {
    const snapshot = {
      package: '@876/billing',
      symbols: [
        {
          name: 'createInvoice',
          kind: 'function',
          signature:
            'createInvoice(input: CreateInvoiceInput): Promise<Invoice>',
          description: 'Creates a draft invoice for an organization.',
          since: '2.4.0',
          parameters: [
            {
              name: 'amountCents',
              type: 'number',
              required: true,
              description: 'Amount in cents.',
            },
          ],
          returns: {
            type: 'Promise<Invoice>',
            description: 'The created invoice record.',
          },
          errors: [
            {
              code: 'billing/invalid-amount',
              when: 'Amount must be positive.',
            },
          ],
          examples: [
            {
              language: 'ts',
              title: 'TypeScript',
              code: 'const inv = await client.invoices.createInvoice({ amountCents: 2500 })',
            },
          ],
          source: 'sdk/src/resources/invoices.ts:42',
        },
      ],
    }

    const detail = detailWith('sec_typedoc', 'typedoc', snapshot)
    expect(hasGeneratedCodeExamples(detail)).toBe(true)

    render(
      <DocsLayerProvider initialMode="built">
        <DocsScrollProvider initialActiveId="createInvoice">
          <DocsReference generated={generated('typedoc', snapshot)} />
          <div data-testid="sticky-aside">
            <DocsFollowingCodePanel fallback={[]} />
          </div>
        </DocsScrollProvider>
      </DocsLayerProvider>
    )

    expect(screen.getByText('Available since 2.4.0')).toBeTruthy()
    expect(screen.getByText('Promise<Invoice>')).toBeTruthy()
    expect(screen.getByText('billing/invalid-amount')).toBeTruthy()
    expect(screen.getByText('sdk/src/resources/invoices.ts:42')).toBeTruthy()
    expect(screen.getByTestId('sticky-aside').textContent).toContain(
      'amountCents: 2500'
    )
  })

  it('renders Prisma/schema entities with id-first collapsible attributes, secret masking, relations, indexes, and sticky JSON sample', () => {
    const snapshot = {
      models: [
        {
          name: 'Invoice',
          table: 'invoices',
          owner: 'billing',
          description: 'Customer invoice ledger entry.',
          fields: [
            {
              name: 'webhookSecret',
              type: 'string',
              required: true,
              secret: true,
              default: 'whsec_live_123456',
              description: 'Signing secret.',
            },
            {
              name: 'id',
              type: 'string',
              required: true,
              description: 'Primary key.',
            },
            {
              name: 'customerEmail',
              type: 'string',
              required: true,
              pii: true,
              description: 'Recipient email.',
            },
            {
              name: 'archivedAt',
              type: 'datetime',
              required: false,
              secondary: true,
              description: 'Archive timestamp.',
            },
          ],
          relations: [
            {
              field: 'organization',
              target: 'Organization',
              onDelete: 'Cascade',
            },
          ],
          indexes: ['@@index([organizationId, status])'],
          constraints: ['@@unique([organizationId, number])'],
          dataHandling: 'Retained for 7 years; PII scrubbed on erasure.',
          source: 'apps/api/prisma/schema.prisma:108',
          example: { id: 'inv_1', customerEmail: 'billing@example.com' },
        },
      ],
    }

    const detail = detailWith('sec_schema', 'schema', snapshot)
    expect(hasGeneratedCodeExamples(detail)).toBe(true)

    const { container } = render(
      <DocsLayerProvider initialMode="built">
        <DocsScrollProvider initialActiveId="Invoice">
          <DocsReference generated={generated('schema', snapshot)} />
          <div data-testid="sticky-aside">
            <DocsFollowingCodePanel fallback={[]} />
          </div>
        </DocsScrollProvider>
      </DocsLayerProvider>
    )

    expect(screen.getAllByText('invoices').length).toBeGreaterThan(0)
    expect(screen.getByText('Organization')).toBeTruthy()
    expect(screen.getByText('@@index([organizationId, status])')).toBeTruthy()
    expect(
      screen.getByText('Retained for 7 years; PII scrubbed on erasure.')
    ).toBeTruthy()
    expect(screen.getByText('PII')).toBeTruthy()
    // Secret value is masked everywhere
    expect(container.textContent).toContain('<SECRET_VALUE>')
    expect(container.textContent).not.toContain('whsec_live_123456')
    // Sticky panel shows sample JSON
    expect(screen.getByTestId('sticky-aside').textContent).toContain('inv_1')
  })

  it('renders filterable Error Catalogue with live search, domain chips, and Where raised disclosure', () => {
    render(
      <DocsLayerProvider initialMode="built">
        <DocsReference
          generated={generated('error-catalog', {
            errors: [
              {
                code: 'billing/card-declined',
                domain: 'billing',
                message: 'Payment method was declined.',
                status: 402,
                retryable: true,
                owner: 'billing',
                state: 'active',
                thrownBy: [
                  {
                    path: 'apps/api/src/modules/charges/charges.service.ts',
                    symbol: 'createCharge',
                    line: 42,
                  },
                ],
              },
              {
                code: 'auth/token-expired',
                domain: 'auth',
                message: 'Access token has expired.',
                status: 401,
                retryable: false,
                owner: 'identity',
                state: 'active',
                thrownBy: [
                  {
                    path: 'apps/api/src/middleware/authenticate.ts',
                    symbol: 'verifyToken',
                  },
                ],
              },
            ],
          })}
        />
      </DocsLayerProvider>
    )

    expect(screen.getByText('billing/card-declined')).toBeTruthy()
    expect(screen.getByText('auth/token-expired')).toBeTruthy()
    expect(
      screen.getByText(
        'apps/api/src/modules/charges/charges.service.ts#createCharge:42'
      )
    ).toBeTruthy()

    // Filter by domain button
    fireEvent.click(screen.getByRole('button', { name: 'auth' }))
    expect(screen.getByText('auth/token-expired')).toBeTruthy()
    expect(screen.queryByText('billing/card-declined')).toBeNull()

    // Reset to All and search by text
    fireEvent.click(screen.getByRole('button', { name: 'All' }))
    fireEvent.change(screen.getByLabelText('Filter error codes'), {
      target: { value: 'declined' },
    })
    expect(screen.getByText('billing/card-declined')).toBeTruthy()
    expect(screen.queryByText('auth/token-expired')).toBeNull()
  })

  it('renders MCP tool registry tools + operations with collapsible schemas, sequencing, sideEffects, and sticky code panel', () => {
    const snapshot = {
      tools: [
        {
          name: 'projects_read',
          title: 'Read projects data',
          description: 'Reads project entities and docs.',
          sequencing: 'Call projects_context first to locate the project key.',
          sideEffects: ['Read-only; no state mutation.'],
          inputSchema: {
            type: 'object',
            required: ['operation'],
            properties: {
              operation: { type: 'string', description: 'Operation id.' },
              filter: {
                type: 'object',
                description: 'Query filters.',
                properties: {
                  status: { type: 'string', description: 'Lifecycle filter.' },
                },
              },
            },
          },
          outputSchema: {
            type: 'object',
            properties: {
              items: { type: 'array', description: 'Returned rows.' },
            },
          },
        },
      ],
      operations: [
        {
          id: 'docs.check',
          resource: 'docs',
          action: 'check',
          route: 'GET /docs/check',
          effect: 'read',
          summary: 'Checks documentation drift for a project.',
          inputSchema: {
            type: 'object',
            required: ['project'],
            properties: {
              project: { type: 'string', description: 'Project key.' },
            },
          },
          cli: 'eight76 docs check --project <key>',
        },
      ],
    }

    const detail = detailWith('sec_mcp', 'mcp-tool-registry', snapshot)
    expect(hasGeneratedCodeExamples(detail)).toBe(true)

    const { container } = render(
      <DocsScrollProvider initialActiveId="projects_read">
        <DocsReference generated={generated('mcp-tool-registry', snapshot)} />
        <div data-testid="sticky-aside">
          <DocsFollowingCodePanel fallback={[]} />
        </div>
      </DocsScrollProvider>
    )

    expect(screen.getByText('Read projects data')).toBeTruthy()
    expect(
      screen.getByText(
        'Call projects_context first to locate the project key.'
      )
    ).toBeTruthy()
    expect(screen.getByText('Read-only; no state mutation.')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'docs.check' })).toBeTruthy()
    expect(screen.getByText('GET /docs/check')).toBeTruthy()

    // Expand nested child parameter via Expand all
    expect(container.textContent).not.toContain('Lifecycle filter.')
    fireEvent.click(screen.getByTestId('toggle-all'))
    expect(container.textContent).toContain('Lifecycle filter.')

    // Sticky panel reflects active tool call + request & response schemas
    const stickyText = screen.getByTestId('sticky-aside').textContent ?? ''
    expect(stickyText).toContain('projects_read')
    expect(stickyText).toContain('"operation": "string"')
    expect(stickyText).toContain('"items": []')
  })

  it('renders CLI commands with usage, arguments, options, env, exit codes, and sticky panel examples', () => {
    const snapshot = {
      bin: 'eight76',
      commands: [
        {
          name: 'docs check',
          usage: 'eight76 docs check --project <key>',
          description: 'Checks documentation health and drift.',
          args: [
            { name: 'path', required: false, description: 'Optional path.' },
          ],
          options: [
            {
              name: '--project',
              type: 'string',
              required: true,
              description: 'Target project key.',
            },
          ],
          env: [
            {
              name: 'EIGHT76_TOKEN',
              required: true,
              description: 'API authentication token.',
            },
          ],
          exitCodes: [
            { code: 0, meaning: 'Documentation is clean.' },
            { code: 2, meaning: 'Validation or drift failure.' },
          ],
          examples: [
            {
              language: 'bash',
              title: 'Check project',
              code: 'eight76 docs check --project core',
            },
          ],
        },
      ],
    }

    const detail = detailWith('sec_cli', 'cli', snapshot)
    expect(hasGeneratedCodeExamples(detail)).toBe(true)

    render(
      <DocsScrollProvider initialActiveId="docs check">
        <DocsReference generated={generated('cli', snapshot)} />
        <div data-testid="sticky-aside">
          <DocsFollowingCodePanel fallback={[]} />
        </div>
      </DocsScrollProvider>
    )

    expect(
      screen.getAllByText('eight76 docs check --project <key>').length
    ).toBeGreaterThan(0)
    expect(screen.getByText('EIGHT76_TOKEN')).toBeTruthy()
    expect(screen.getByText('Validation or drift failure.')).toBeTruthy()
    expect(screen.getByTestId('sticky-aside').textContent).toContain(
      'eight76 docs check --project core'
    )
  })
})
