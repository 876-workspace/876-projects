/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DocsPageDetail } from '@876/projects/contracts'

import {
  DOCS_CODE_LANGUAGE_STORAGE_KEY,
  DocsCodePanel,
} from './docs-code-panel.js'
import { DocsFields } from './docs-fields.js'
import { DocsSectionBody } from './docs-section-body.js'
import { DocsShell } from './docs-shell.js'
import { DocsDetail, DocsPageAside, docsCodeExamples } from './docs-data.js'

afterEach(() => {
  cleanup()
  try {
    window.localStorage.removeItem(DOCS_CODE_LANGUAGE_STORAGE_KEY)
    window.history.replaceState(null, '', '/')
  } catch {
    // ignore
  }
})

describe('DocsFields', () => {
  it('renders stored endpoint scopes under Permissions without changing the stored fields', () => {
    const fields = {
      method: 'GET',
      path: '/invoices',
      scopes: ['invoices:read'],
    }
    const { rerender } = render(<DocsFields kind="endpoint" fields={fields} />)
    expect(
      screen.getByRole('heading', { name: 'Permissions' })
    ).toBeInTheDocument()
    expect(screen.getByText('invoices:read')).toBeInTheDocument()
    expect(screen.queryByText('Scopes')).toBeNull()
    expect(fields.scopes).toEqual(['invoices:read'])
    rerender(
      <DocsFields
        kind="endpoint"
        fields={{ ...fields, permissions: ['invoices:write'] }}
      />
    )
    expect(screen.getByText('invoices:write')).toBeInTheDocument()
    expect(screen.queryByText('invoices:read')).toBeNull()
  })
  it('renders an sdk-method as tables and lists', () => {
    render(
      <DocsFields
        kind="sdk-method"
        fields={{
          signature: 'list(id: string)',
          parameters: [
            {
              name: 'id',
              type: 'string',
              required: true,
              default: null,
              description: 'The id',
            },
          ],
          errors: [{ code: 'E1', when: 'never' }],
        }}
      />
    )
    expect(
      screen.getByRole('columnheader', { name: 'Description' })
    ).toBeInTheDocument()
    expect(screen.getByText('string').tagName).toBe('CODE')
    expect(screen.getByText('The id')).toBeInTheDocument()
    expect(screen.getByText('list(id: string)')).toBeInTheDocument()
  })
  it('never renders maintainer-tier fields such as rule status and open questions', () => {
    render(
      <DocsFields
        kind="business-rule"
        fields={{
          rule: 'Pay on time',
          status: 'observed',
          openQuestions: ['Grace period?'],
          sidebarLabel: 'Paying on time',
        }}
      />
    )
    expect(screen.getByText('Pay on time')).toBeInTheDocument()
    for (const text of [
      'Observed in code',
      'observed',
      'Open questions',
      'Grace period?',
      'Rule status',
      'Paying on time',
    ])
      expect(screen.queryByText(text)).toBeNull()
  })
  it('labels fields from the template and humanizes only unlabelled custom fields', () => {
    render(
      <DocsFields
        kind="business-rule"
        tier="detail"
        fields={{
          enforcedAt: ['apps/billing-api/src/late-fees.ts#applyLateFee'],
          graceNote: ['Seven days.'],
        }}
      />
    )
    expect(screen.getByText("Where it's checked")).toBeInTheDocument()
    expect(screen.queryByText('Enforced at')).toBeNull()
    expect(screen.getByText('Grace note')).toBeInTheDocument()
  })
  it('shows a reader names for unit and entity keys, and the detail tier the keys', () => {
    const references = new Map([
      [
        'feature:./send-invoice',
        { title: 'Send an invoice', pageKey: 'features/send' },
      ],
    ])
    const { rerender } = render(
      <DocsFields
        kind="feature"
        base="/projects/prj/docs"
        references={references}
        fields={{
          related: ['feature:./send-invoice', 'feature:./void-invoice'],
        }}
      />
    )
    expect(
      screen.getByRole('link', { name: 'Send an invoice' })
    ).toHaveAttribute('href', '/projects/prj/docs/features/send')
    expect(screen.getByText('Void invoice')).toBeInTheDocument()
    expect(document.body).not.toHaveTextContent('feature:')
    rerender(
      <DocsFields
        kind="architecture"
        fields={{
          containers: [
            {
              name: 'Billing API',
              kind: 'service',
              entityKey: 'module:apps/billing-api',
              responsibility: 'Invoices.',
            },
          ],
        }}
      />
    )
    expect(screen.getByText('Billing API')).toBeInTheDocument()
    expect(document.body).not.toHaveTextContent('module:apps/billing-api')
    expect(
      screen.queryByRole('columnheader', { name: 'Entity key' })
    ).toBeNull()
  })
  it('renders a feature page with string entryPoints and with {type,label,source} object entryPoints', () => {
    const featureUnit = {
      kind: 'feature' as const,
      unitKey: 'feature:./create-invoice',
      status: 'verified' as const,
    }
    const { rerender } = render(
      <DocsDetail
        unit={featureUnit}
        detail={makePageDetail({
          purpose: 'Create and send an invoice to a customer.',
          actors: ['Billing admin'],
          entryPoints: [
            'POST /v1/invoices',
            'src/features/invoices/create-invoice.tsx',
          ],
          behaviour: ['Validates line items and totals.'],
        })}
      />
    )
    expect(
      screen.getByRole('heading', { name: 'How to use it' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Where to find it' })
    ).toBeInTheDocument()
    expect(screen.getByText('POST /v1/invoices')).toBeInTheDocument()
    expect(
      screen.getByText('src/features/invoices/create-invoice.tsx')
    ).toBeInTheDocument()

    rerender(
      <DocsDetail
        unit={featureUnit}
        detail={makePageDetail({
          purpose: 'Create and send an invoice to a customer.',
          actors: ['Billing admin'],
          entryPoints: [
            {
              type: 'screen',
              label: 'New invoice dialog',
              source: 'src/features/invoices/create-invoice.tsx',
            },
            {
              type: 'endpoint',
              label: 'POST /v1/invoices',
              source: 'apps/api/src/modules/invoices/invoices.routes.ts#create',
            },
          ],
          behaviour: ['Validates line items and totals.'],
        })}
      />
    )
    expect(
      screen.getByRole('columnheader', { name: 'Type' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('columnheader', { name: 'Label' })
    ).toBeInTheDocument()
    // Code locations are not part of the reading flow (D05).
    expect(screen.queryByRole('columnheader', { name: 'Source' })).toBeNull()
    expect(screen.getByText('screen').tagName).toBe('CODE')
    expect(screen.getByText('New invoice dialog')).toBeInTheDocument()
    expect(
      screen.queryByText('src/features/invoices/create-invoice.tsx')
    ).toBeNull()
    expect(screen.getByText('POST /v1/invoices')).toBeInTheDocument()

    rerender(
      <DocsFields
        kind="feature"
        tier="detail"
        fields={{
          entryPoints: [
            {
              type: 'screen',
              label: 'New invoice dialog',
              source: 'src/features/invoices/create-invoice.tsx',
            },
          ],
        }}
      />
    )
    expect(
      screen.getByRole('columnheader', { name: 'Source' })
    ).toBeInTheDocument()
    expect(
      screen.getByText('src/features/invoices/create-invoice.tsx').tagName
    ).toBe('CODE')
  })
})

describe('DocsSectionBody', () => {
  it('shows a notice for an invalid exhibit and keeps surrounding text', () => {
    render(
      <DocsSectionBody
        markdown={'Before\n\n```exhibit diagram.flow\n{not json\n```\n\nAfter'}
      />
    )
    expect(
      screen.getByText('This diagram could not be displayed.')
    ).toBeInTheDocument()
    expect(screen.getByText('Before')).toBeInTheDocument()
    expect(screen.getByText('After')).toBeInTheDocument()
  })
  it('shows a notice for an unknown exhibit type', () => {
    render(<DocsSectionBody markdown={'```exhibit nope\n{}\n```'} />)
    expect(screen.getByRole('status')).toHaveTextContent(
      'could not be displayed'
    )
  })
})

describe('DocsCodePanel', () => {
  const ts = { language: 'typescript', title: 'List', code: 'a()' }
  const py = { language: 'python', title: 'List', code: 'b()' }
  it('hides tabs for one language', () => {
    render(<DocsCodePanel examples={[ts]} />)
    expect(screen.queryByRole('tab')).toBeNull()
    expect(screen.getByRole('button', { name: 'Copy' })).toBeInTheDocument()
    expect(screen.getByText('List')).toBeInTheDocument()
  })
  it('switches language tabs', () => {
    render(<DocsCodePanel examples={[ts, py]} />)
    expect(screen.getAllByRole('tab')).toHaveLength(2)
    expect(screen.getByText('a()')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: 'python' }))
    expect(screen.getByText('b()')).toBeInTheDocument()
  })
})

describe('DocsShell aside', () => {
  it('prefers aside over toc', () => {
    render(
      <DocsShell nav={<nav />} toc={<div>TOC</div>} aside={<div>PANEL</div>}>
        <p>x</p>
      </DocsShell>
    )
    expect(screen.getByText('PANEL')).toBeInTheDocument()
    expect(screen.queryByText('TOC')).toBeNull()
  })
})

describe('DocsDetail header', () => {
  const detail = {
    object: 'projects.docs-page-detail',
    placement: null,
    page: {
      id: 'p',
      key: 'k',
      title: 'T',
      summary: null,
      projectId: 'prj',
      mode: 'reference',
      audience: 'developer',
      visibility: 'internal',
      lifecycle: 'active',
      updatedAt: 1,
      sourceReferences: ['src/a.ts'],
    },
    sections: [],
    parents: [],
  } as unknown as DocsPageDetail
  it.each(['stub', 'draft', 'stale'] as const)(
    'shows no status pill, notice or audience line for a %s page',
    (status) => {
      render(
        <DocsDetail
          detail={detail}
          unit={{ kind: null, unitKey: null, status }}
        />
      )
      expect(screen.queryByText('Not yet documented')).toBeNull()
      expect(screen.queryByText('Draft')).toBeNull()
      expect(screen.queryByText('Out of date')).toBeNull()
      expect(screen.queryByText(/Audience/)).toBeNull()
      expect(screen.queryByText('src/a.ts')).toBeNull()
    }
  )
})

function makePageDetail(
  fields: Record<string, unknown>,
  pageOver: Record<string, unknown> = {}
): DocsPageDetail {
  return {
    object: 'projects.docs-page-detail',
    placement: null,
    page: {
      id: 'pg_1',
      key: 'ref/item',
      title: 'Create a customer',
      summary: 'Creates a new customer record.',
      projectId: 'prj',
      mode: 'reference',
      audience: 'developer',
      visibility: 'internal',
      lifecycle: 'active',
      publishedRevisionId: 'rev_1',
      updatedAt: 1_700_000_000,
      ...pageOver,
    },
    sections: [
      {
        object: 'projects.docs-section',
        id: 'sec_fields',
        tenantId: 't',
        projectId: 'prj',
        pageId: 'pg_1',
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
  } as unknown as DocsPageDetail
}

describe('Stripe-style reference layouts (16c)', () => {
  it('renders an sdk-method page with nested parameters indented, required/optional shown, and signature + example in the right column', () => {
    const unit = {
      kind: 'sdk-method' as const,
      unitKey: 'sdk-method:customers.create',
      status: 'verified' as const,
    }
    const detail = makePageDetail({
      resource: 'sdk-resource:customers',
      signature:
        'customers.create(input: CreateCustomerInput): Promise<Customer>',
      parameters: [
        {
          name: 'email',
          type: 'string',
          required: true,
          default: null,
          description: 'Customer email address.',
        },
        {
          name: 'address.city',
          type: 'string',
          required: false,
          default: 'Kingston',
          description: 'Billing city.',
        },
      ],
      returns: {
        type: 'Customer',
        description: 'The newly created customer.',
      },
      errors: [{ code: 'billing/duplicate-customer', when: 'Email exists.' }],
      examples: [
        {
          language: 'TypeScript',
          title: 'Create customer',
          code: 'const customer = await client.customers.create({ email: "a@example.com" })',
          response: '{ "id": "cus_1", "email": "a@example.com" }',
        },
      ],
    })
    const examples = docsCodeExamples(detail, unit)
    const { container } = render(
      <DocsShell nav={<nav />} aside={<DocsPageAside examples={examples} />}>
        <DocsDetail detail={detail} unit={unit} />
      </DocsShell>
    )
    const article = container.querySelector('article')!
    const centre = article.querySelector<HTMLDivElement>(
      '#parameters [data-column="centre"]'
    )!
    expect(within(centre).getByText('email')).toBeInTheDocument()
    expect(within(centre).getByText('required')).toBeInTheDocument()
    expect(within(centre).getByText('optional')).toBeInTheDocument()
    expect(within(centre).getByText(/Default:/)).toBeInTheDocument()
    expect(within(centre).getByText('Kingston')).toBeInTheDocument()

    const nestedCell = within(centre).getByText('address.city').closest('td')!
    expect(nestedCell).toHaveAttribute('data-depth', '1')
    expect(nestedCell.getAttribute('style')).toContain('padding-left')

    const desktopRight = container.querySelector<HTMLDivElement>(
      '.xl\\:block[data-column="right"]'
    )!
    expect(desktopRight).toHaveTextContent(
      'customers.create(input: CreateCustomerInput): Promise<Customer>'
    )
    expect(desktopRight).toHaveTextContent(
      'const customer = await client.customers.create({ email: "a@example.com" })'
    )
    expect(desktopRight).toHaveTextContent('"id": "cus_1"')
  })

  it('renders an endpoint page with method and path in the right column, errors in the centre, and nothing for an empty sideEffects', () => {
    const unit = {
      kind: 'endpoint' as const,
      unitKey: 'endpoint:POST:/v1/issues',
      status: 'verified' as const,
    }
    const detail = makePageDetail({
      method: 'post',
      path: '/v1/organizations/{organizationId}/issues',
      params: [
        {
          name: 'organizationId',
          in: 'path',
          type: 'string',
          required: true,
          description: 'Organization ID.',
        },
      ],
      errors: ['projects/issue-invalid: Title is blank.'],
      sideEffects: [],
      example:
        'curl -X POST https://api.example.com/v1/organizations/org_1/issues',
    })
    const examples = docsCodeExamples(detail, unit)
    const { container } = render(
      <DocsShell nav={<nav />} aside={<DocsPageAside examples={examples} />}>
        <DocsDetail detail={detail} unit={unit} />
      </DocsShell>
    )
    const desktopRight = container.querySelector<HTMLDivElement>(
      '.xl\\:block[data-column="right"]'
    )!
    expect(within(desktopRight).getByText('POST')).toBeInTheDocument()
    expect(
      within(desktopRight).getByText(
        '/v1/organizations/{organizationId}/issues'
      )
    ).toBeInTheDocument()

    const article = container.querySelector('article')!
    expect(
      within(article).getByRole('heading', { name: 'Errors' })
    ).toBeInTheDocument()
    expect(
      within(article).getByText('projects/issue-invalid: Title is blank.')
    ).toBeInTheDocument()
    expect(
      within(article).queryByRole('heading', { name: /Side effects/i })
    ).toBeNull()
  })

  it('renders an sdk-resource page with attributes in the centre and example on the right, and one column without an example', () => {
    const unit = {
      kind: 'sdk-resource' as const,
      unitKey: 'sdk-resource:issues',
      status: 'verified' as const,
    }
    const baseFields = {
      name: 'issues',
      package: '@876/projects',
      description: 'Work items tracked in a Project.',
      object: [
        {
          name: 'id',
          type: 'string',
          required: true,
          nullable: false,
          description: 'Unique identifier.',
        },
      ],
      methods: ['sdk-method:sdk/issues/create'],
    }
    const withExample = makePageDetail({
      ...baseFields,
      example: { id: 'iss_1', title: 'First issue' },
    })
    const withExampleList = docsCodeExamples(withExample, unit)
    const { container, rerender } = render(
      <DocsShell
        nav={<nav />}
        aside={
          withExampleList.length > 0 ? (
            <DocsPageAside examples={withExampleList} />
          ) : undefined
        }
      >
        <DocsDetail detail={withExample} unit={unit} />
      </DocsShell>
    )
    expect(container.querySelector('article')).toHaveAttribute(
      'data-columns',
      '2'
    )
    expect(screen.getByText('Unique identifier.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Create' })).toHaveAttribute(
      'href',
      '/projects/prj/docs/sdk/issues/create'
    )
    const desktopRight = container.querySelector(
      '.xl\\:block[data-column="right"]'
    )!
    expect(desktopRight).toHaveTextContent('"id": "iss_1"')

    const withoutExample = makePageDetail(baseFields)
    const withoutExampleList = docsCodeExamples(withoutExample, unit)
    expect(withoutExampleList).toHaveLength(0)
    rerender(
      <DocsShell
        nav={<nav />}
        aside={
          withoutExampleList.length > 0 ? (
            <DocsPageAside examples={withoutExampleList} />
          ) : undefined
        }
      >
        <DocsDetail detail={withoutExample} unit={unit} />
      </DocsShell>
    )
    expect(container.querySelector('article')).toHaveAttribute(
      'data-columns',
      '1'
    )
    expect(container.querySelector('[data-column="right"]')).toBeNull()
  })

  it('persists chosen client language in localStorage across pages and falls back to the first tab when localStorage throws', () => {
    const examples = [
      { language: 'curl', title: 'cURL', code: 'curl https://api.example.com' },
      {
        language: 'TypeScript',
        title: 'SDK',
        code: 'await client.issues.list()',
      },
    ]
    const { unmount } = render(<DocsCodePanel examples={examples} />)
    const tabs = screen.getAllByRole('tab')
    expect(tabs.map((tab) => tab.textContent)).toEqual(['curl', 'TypeScript'])
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true')

    fireEvent.click(screen.getByRole('tab', { name: 'TypeScript' }))
    expect(window.localStorage.getItem(DOCS_CODE_LANGUAGE_STORAGE_KEY)).toBe(
      'TypeScript'
    )
    expect(screen.getByText('await client.issues.list()')).toBeInTheDocument()
    unmount()

    const { unmount: unmountSecond } = render(
      <DocsCodePanel
        examples={[
          {
            language: 'curl',
            title: 'cURL 2',
            code: 'curl -X POST https://api.example.com/issues',
          },
          {
            language: 'TypeScript',
            title: 'SDK 2',
            code: 'await client.issues.create({ title: "New" })',
          },
        ]}
      />
    )
    expect(screen.getByRole('tab', { name: 'TypeScript' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
    expect(
      screen.getByText('await client.issues.create({ title: "New" })')
    ).toBeInTheDocument()
    unmountSecond()

    // Clear the URL query param to simulate a fresh page with no `?lang=`.
    window.history.replaceState(null, '', '/')
    const getItemSpy = vi
      .spyOn(Storage.prototype, 'getItem')
      .mockImplementation(() => {
        throw new Error('Storage disabled')
      })
    try {
      render(<DocsCodePanel examples={examples} />)
      expect(screen.getByRole('tab', { name: 'curl' })).toHaveAttribute(
        'aria-selected',
        'true'
      )
      expect(
        screen.getByText('curl https://api.example.com')
      ).toBeInTheDocument()
    } finally {
      getItemSpy.mockRestore()
    }
  })

  it('renders the narrow-screen code panel with xl:hidden directly after its centre block', () => {
    const unit = {
      kind: 'sdk-method' as const,
      unitKey: 'sdk-method:issues.retrieve',
      status: 'verified' as const,
    }
    const detail = makePageDetail({
      signature: 'issues.retrieve(id: string)',
      parameters: [
        {
          name: 'id',
          type: 'string',
          required: true,
          description: 'Issue ID.',
        },
      ],
      examples: [
        {
          language: 'TypeScript',
          title: 'Retrieve',
          code: 'await client.issues.retrieve("iss_1")',
        },
      ],
    })
    const { container } = render(<DocsDetail detail={detail} unit={unit} />)
    const section = container.querySelector('section#parameters')!
    const centre = section.querySelector('[data-column="centre"]')!
    const narrowRight = section.querySelector('[data-column="right"]')!
    expect(narrowRight.className).toContain('xl:hidden')
    expect(centre.nextElementSibling).toBe(narrowRight)
    expect(narrowRight).toHaveTextContent(
      'await client.issues.retrieve("iss_1")'
    )
  })
})
