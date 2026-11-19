/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DocsPageDetail, DocsUnitKind } from '@876/projects/contracts'

import { DocsDetail, DocsToc } from './docs-data.js'
import { DocsFeatureLinksData } from './docs-feature-links.js'
import { loadDocsFeatureReferences } from '../docs-feature-data.js'
import { unitMetaFromPage } from '../docs-units.js'

const mocks = vi.hoisted(() => ({
  pages: vi.fn(),
  pageByKey: vi.fn(),
  retrieve: vi.fn(),
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    docs: { pages: mocks.pages, pageByKey: mocks.pageByKey },
    software: { retrieve: mocks.retrieve },
  },
}))
vi.mock('./docs-page-actions.js', () => ({ DocsPageActions: () => null }))

function detailOf(
  fields: Record<string, unknown>,
  kind: DocsUnitKind = 'feature',
  page: Record<string, unknown> = {}
): DocsPageDetail {
  return {
    object: 'projects.docs-page-detail',
    placement: null,
    page: {
      id: 'feature',
      projectId: 'prj',
      key: 'features/invoices',
      title: 'Create an invoice',
      summary: 'A shorter summary.',
      unitKind: kind,
      unitKey: 'feature:invoices',
      unitStatus: 'verified',
      entityId: null,
      mode: 'explanation',
      visibility: 'internal',
      lifecycle: 'active',
      publishedRevisionId: 'rev_1',
      updatedAt: 1_700_000_000,
      ...page,
    },
    sections: [
      {
        id: 'fields',
        key: 'fields',
        title: 'Structured fields',
        bodyMarkdown: `\`\`\`json\n${JSON.stringify(fields)}\n\`\`\``,
        verifiedAt: null,
      },
    ],
    parents: [],
  } as unknown as DocsPageDetail
}

const rulePages = [
  detailOf(
    { rule: 'An invoice must have at least one line.', status: 'specified' },
    'business-rule',
    {
      id: 'r1',
      key: 'rules/line',
      title: 'At least one line',
      unitKey: 'business-rule:line',
    }
  ),
  detailOf(
    { rule: 'Totals are rounded to two decimal places.', status: 'observed' },
    'business-rule',
    {
      id: 'r2',
      key: 'rules/rounding',
      title: 'Rounding totals',
      unitKey: 'business-rule:rounding',
    }
  ),
]
const dependency = detailOf({}, 'overview', {
  id: 'service',
  key: 'services/billing',
  title: 'Billing documentation',
  unitKey: 'overview:billing',
  entityId: 'ent_billing',
  mode: 'overview',
  summary: 'Stores invoices and sends them to customers.',
})

beforeEach(() => {
  mocks.pages.mockResolvedValue({
    data: [...rulePages, dependency].map((detail) => detail.page),
    error: null,
  })
  mocks.pageByKey.mockImplementation(async (_org, _project, key) => ({
    data: rulePages.find((detail) => detail.page.key === key),
    error: null,
  }))
  mocks.retrieve.mockResolvedValue({
    data: {
      id: 'ent_billing',
      key: 'billing',
      name: 'Billing service',
      kind: 'service',
      summary: 'Entity summary.',
    },
    error: null,
  })
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

async function renderFeature(detail: DocsPageDetail) {
  const references = loadDocsFeatureReferences('org', 'prj', detail)
  const fields = JSON.parse(detail.sections[0].bodyMarkdown!.split('\n')[1])
  const linkedFields = {
    businessRules: await DocsFeatureLinksData({
      name: 'businessRules',
      keys: fields.businessRules ?? [],
      base: '/projects/prj/docs',
      references,
    }),
    dependsOn: await DocsFeatureLinksData({
      name: 'dependsOn',
      keys: fields.dependsOn ?? [],
      base: '/projects/prj/docs',
      references,
    }),
  }
  return render(
    <DocsDetail
      detail={detail}
      unit={unitMetaFromPage(detail.page)}
      linkedFields={linkedFields}
    />
  )
}

describe('Feature-first reader', () => {
  it('renders purpose, grouped entry points, behaviour, options, linked rules and dependencies in order', async () => {
    const detail = detailOf({
      purpose: 'Create and send an invoice.',
      actors: ['Billing admin'],
      entryPoints: [
        { type: 'screen', label: 'New invoice', source: 'src/invoices.tsx' },
        {
          type: 'endpoint',
          label: 'POST /invoices',
          source: 'src/invoices.ts',
        },
        {
          type: 'screen',
          label: 'Duplicate invoice',
          source: 'src/duplicate.tsx',
        },
      ],
      behaviour: ['Validates line items.'],
      options: [
        {
          name: 'send',
          values: 'true, false',
          default: false,
          effect: 'Send on creation.',
        },
      ],
      businessRules: ['business-rule:line', 'business-rule:rounding'],
      dependsOn: ['billing', 'overview:billing'],
      effects: ['An invoice is stored.'],
      failures: [{ when: 'No line items', whatHappens: 'Creation fails.' }],
      limits: ['One currency per invoice.'],
      checkItWorks: ['Create a draft.'],
      related: ['feature:send-invoice'],
    })
    const { container } = await renderFeature(detail)
    expect(
      screen
        .getAllByRole('heading', { level: 2 })
        .map((heading) => heading.textContent)
    ).toEqual([
      'In plain words',
      'How to use it',
      'How it works',
      'Options',
      'The rules it follows',
      'What it is built on',
      'What it changes',
      'When it fails',
      'Limits',
      'Check it works',
      'Related',
    ])
    expect(screen.getAllByText('Create and send an invoice.')).toHaveLength(1)
    expect(screen.getByText('Create and send an invoice.').tagName).toBe('P')
    expect(screen.queryByText('Purpose')).toBeNull()
    const header = container.querySelector('header')!
    expect(header.nextElementSibling?.firstElementChild).toHaveAttribute(
      'id',
      'in-plain-words'
    )
    const entryRows = within(
      screen.getByRole('heading', { name: 'How to use it' }).closest('section')!
    )
      .getAllByRole('row')
      .slice(1)
    // Code locations are for How it's built, not the reading flow (D05).
    expect(entryRows.map((row) => row.textContent)).toEqual([
      'screenNew invoice',
      'screenDuplicate invoice',
      'endpointPOST /invoices',
    ])
    const rules = screen
      .getByRole('heading', { name: 'The rules it follows' })
      .closest('section')!
    expect(within(rules).getAllByRole('listitem')).toHaveLength(2)
    expect(
      within(rules).getByText('An invoice must have at least one line.')
    ).toBeInTheDocument()
    expect(
      within(rules).getByText('Totals are rounded to two decimal places.')
    ).toBeInTheDocument()
    // No rule status for readers (D04).
    expect(rules).not.toHaveTextContent(/specified|observed/)
    expect(
      within(rules).getByRole('link', { name: 'At least one line' })
    ).toHaveAttribute('href', '/projects/prj/docs/rules/line')
    const dependencies = screen
      .getByRole('heading', { name: 'What it is built on' })
      .closest('section')!
    expect(
      within(dependencies).getAllByRole('link', { name: 'Billing service' })
    ).toHaveLength(2)
    expect(within(dependencies).getAllByText('Service')).toHaveLength(2)
    expect(
      within(dependencies).getAllByText(
        'Stores invoices and sends them to customers.'
      )
    ).toHaveLength(2)
    expect(
      within(dependencies).getAllByRole('link', { name: 'Billing service' })[0]
    ).toHaveAttribute('href', '/projects/prj/docs/services/billing')
    render(<DocsToc detail={detail} unit={unitMetaFromPage(detail.page)} />)
    expect(
      screen.getByRole('navigation', { name: 'On this page' })
    ).toHaveTextContent('The rules it followsWhat it is built on')
  })

  it('renders string entryPoints with no options or empty blocks', () => {
    const detail = detailOf({
      purpose: 'Create an invoice.',
      entryPoints: 'POST /invoices',
      behaviour: ['Stores a draft.'],
      options: [],
      businessRules: [],
      dependsOn: [],
    })
    render(<DocsDetail detail={detail} unit={unitMetaFromPage(detail.page)} />)
    expect(screen.getByText('POST /invoices')).toBeInTheDocument()
    expect(
      screen
        .getAllByRole('heading', { level: 2 })
        .map((heading) => heading.textContent)
    ).toEqual(['In plain words', 'How to use it', 'How it works'])
  })

  it('names a missing rule in words, never as its key, and never links a stub', async () => {
    mocks.pages.mockResolvedValue({
      data: [
        detailOf({}, 'business-rule', {
          key: 'stub',
          unitKey: 'business-rule:stub',
          unitStatus: 'stub',
        }).page,
      ],
      error: null,
    })
    await renderFeature(
      detailOf({
        purpose: 'Create an invoice.',
        businessRules: ['business-rule:missing', 'business-rule:stub'],
      })
    )
    expect(screen.getByText('Missing')).toBeInTheDocument()
    expect(screen.getByText('Stub')).toBeInTheDocument()
    expect(document.body).not.toHaveTextContent(/business-rule:/)
    expect(screen.queryByText('Not documented yet')).toBeNull()
    expect(screen.queryByRole('link', { name: 'Stub' })).toBeNull()
    expect(mocks.pageByKey).not.toHaveBeenCalled()
  })

  it('shows a reader no rule status chip, even for an undecided rule', async () => {
    mocks.pageByKey.mockResolvedValue({
      data: detailOf(
        { rule: 'The invoice date defaults to today.', status: 'undefined' },
        'business-rule',
        { key: 'rules/line' }
      ),
      error: null,
    })
    await renderFeature(detailOf({ businessRules: ['business-rule:line'] }))
    expect(
      screen.getByText('The invoice date defaults to today.')
    ).toBeInTheDocument()
    expect(screen.queryByText('undefined')).toBeNull()
    expect(document.querySelector('.projects-status-pill')).toBeNull()
  })

  it.each([
    'feature',
    'overview',
    'workflow',
    'business-rule',
    'ui-surface',
  ] as const)(
    'puts %s purpose before every other field and section, even for long text',
    (kind) => {
      const purpose =
        'People use this capability to create invoices and send them to customers, who can then see what they owe and when payment is due.'
      const detail = detailOf(
        {
          purpose,
          route: '/invoices',
          rule: 'Invoices have a date.',
          status: 'observed',
          trigger: 'An invoice is requested.',
        },
        kind
      )
      const { container } = render(
        <DocsDetail detail={detail} unit={unitMetaFromPage(detail.page)} />
      )
      expect(screen.getAllByText(purpose)).toHaveLength(1)
      expect(screen.getAllByRole('heading', { level: 2 })[0]).toHaveTextContent(
        'In plain words'
      )
      expect(container.querySelector('section p')?.textContent).toBe(purpose)
      expect(screen.queryByText('Purpose')).toBeNull()
    }
  )

  it('uses existing published reads and resolves a dependency entity to its overview page', async () => {
    const references = await loadDocsFeatureReferences(
      'org',
      'prj',
      detailOf({
        businessRules: ['business-rule:line', 'business-rule:line'],
        dependsOn: ['billing'],
      })
    )
    expect(mocks.pages).toHaveBeenCalledWith('org', 'prj')
    expect(mocks.pageByKey).toHaveBeenCalledTimes(1)
    expect(mocks.pageByKey).toHaveBeenCalledWith('org', 'prj', 'rules/line')
    expect(mocks.retrieve).toHaveBeenCalledWith('org', 'prj', 'billing')
    expect(references.get('billing')).toMatchObject({
      title: 'Billing service',
      kindLabel: 'Service',
      pageKey: 'services/billing',
    })
  })

  it('keeps an entity without a published page readable without a link to Maintain', async () => {
    mocks.pages.mockResolvedValue({ data: [], error: null })
    await renderFeature(detailOf({ dependsOn: ['billing'] }))
    expect(screen.getByText('Billing service')).toBeInTheDocument()
    expect(screen.getByText('Service')).toBeInTheDocument()
    expect(screen.getByText('Entity summary.')).toBeInTheDocument()
    expect(screen.queryByText('Not documented yet')).toBeNull()
    expect(screen.queryByRole('link', { name: 'Billing service' })).toBeNull()
  })

  it('propagates service failures instead of claiming references are undocumented', async () => {
    mocks.pages.mockResolvedValue({
      data: null,
      error: { code: 'unavailable', message: 'Service unavailable' },
    })
    await expect(
      loadDocsFeatureReferences(
        'org',
        'prj',
        detailOf({ businessRules: ['business-rule:line'] })
      )
    ).rejects.toThrow('Service unavailable')
  })
})
