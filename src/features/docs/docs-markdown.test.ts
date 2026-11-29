import { describe, expect, it } from 'vitest'
import {
  DOC_GENERATOR_NAMES,
  type DocsPageDetail,
} from '@876/projects/contracts'
import { buildReferenceFormulaBody } from '../../../apps/api/src/modules/docs/docs.reference-generators.js'

import {
  docsMarkdownHref,
  docsPageMarkdown,
  isDocsPageExportable,
  serializeMarkdocToMarkdown,
} from './docs-markdown.js'
import { unitMetaFromPage } from './docs-units.js'

function makeDetail(
  pageOverrides: Partial<DocsPageDetail['page']> = {},
  sections: Array<Partial<DocsPageDetail['sections'][number]>> = []
): DocsPageDetail {
  return {
    object: 'projects.docs-page-detail',
    approval: {
      awaiting: false,
      since: null,
      approvedBy: null,
      approvedAt: null,
    },
    placement: null,
    page: {
      object: 'projects.docs-page',
      id: 'pg_1',
      tenantId: 'ten_1',
      projectId: 'prj_1',
      key: 'api/customers',
      title: 'Customers',
      summary: 'Manage billing customer accounts.',
      entityId: null,
      unitKind: null,
      unitKey: null,
      unitStatus: null,
      mode: 'reference',
      audience: 'developer',
      visibility: 'internal',
      lifecycle: 'active',
      parentPageId: null,
      navigationOrder: null,
      publishedRevisionId: 'rev_1',
      structureVersion: 1,
      archivedAt: null,
      createdAt: 1,
      updatedAt: 2,
      ...pageOverrides,
    },
    sections: sections.map((section, index) => ({
      object: 'projects.docs-section',
      id: `sec_${index}`,
      tenantId: 'ten_1',
      projectId: 'prj_1',
      pageId: 'pg_1',
      key: section.key ?? `sec-${index}`,
      title: section.title ?? `Section ${index + 1}`,
      order: section.order ?? index,
      owner: section.owner ?? 'authored',
      bodyMarkdown: section.bodyMarkdown ?? '',
      sourceFingerprint: null,
      verifiedRevision: null,
      verifiedAt: null,
      visibility: section.visibility ?? 'internal',
      version: 1,
      createdAt: 1,
      updatedAt: 2,
      ...section,
    })),
    parents: [],
  }
}

describe('docsMarkdownHref', () => {
  it('builds canonical .md URLs without duplicating .md suffix', () => {
    expect(docsMarkdownHref('prj_1', 'billing/overview')).toBe(
      '/api/projects/prj_1/docs/markdown/billing/overview.md'
    )
    expect(docsMarkdownHref('prj_1', 'billing/overview.md')).toBe(
      '/api/projects/prj_1/docs/markdown/billing/overview.md'
    )
    expect(
      docsMarkdownHref('prj_1', 'billing/overview', 'https://docs.example.com/')
    ).toBe(
      'https://docs.example.com/api/projects/prj_1/docs/markdown/billing/overview.md'
    )
  })
})

describe('serializeMarkdocToMarkdown (Markdoc AST deterministic export)', () => {
  it('flattens nested {% attribute %} trees to indented bullets, groups locations, renders enums, and masks secrets', () => {
    const md = `
{% endpoint method="POST" path="/v1/customers" auth="Bearer token" dataScope="Current organization" %}
Create a billing customer.

{% attribute name="orgId" type="string" required=true in="path" %}
Organization identifier.
{% /attribute %}
{% attribute name="status" type="enum" required=false in="body" %}
Lifecycle status.
{% enum-value value="active" default=true %}Active customer{% /enum-value %}
{% enum-value value="paused" %}Billing paused{% /enum-value %}
{% /attribute %}
{% attribute name="address" type="object" required=false in="body" %}
Billing address.
{% attribute name="city" type="string" required=true %}
City name.
{% /attribute %}
{% /attribute %}
{% attribute name="webhookSecret" type="string" required=false in="body" secret=true default="sk_live_do_not_leak" %}
Signing secret.
{% /attribute %}
{% /endpoint %}
`
    const first = serializeMarkdocToMarkdown(md)
    const second = serializeMarkdocToMarkdown(md)
    expect(first).toBe(second)

    expect(first).toContain('`POST /v1/customers`')
    expect(first).toContain('Auth: Bearer token')
    expect(first).toContain('Data scope: Current organization')
    expect(first).toContain('#### Path parameters')
    expect(first).toContain('#### Body parameters')
    expect(first).toContain(
      '- `orgId` (string, required, in: path): Organization identifier.'
    )
    expect(first).toContain('  - `active` (default): Active customer')
    expect(first).toContain('  - `paused`: Billing paused')
    // Nested child attribute indented under parent
    expect(first).toContain(
      '- `address` (object, in: body): Billing address.\n  - `city` (string, required): City name.'
    )
    // Secret default is masked
    expect(first).toContain('default: <SECRET_VALUE>')
    expect(first).not.toContain('sk_live_do_not_leak')
  })

  it('enforces the {% visibility %} matrix for reader vs maintainer exports (including nested callouts and code)', () => {
    const md = `
{% visibility for="all" %}
Shared paragraph visible to everyone.
{% /visibility %}

{% visibility for="humans" %}
Human-only interactive walkthrough tooltip.
{% /visibility %}

{% visibility for="agents" %}
Agent directive: always send Idempotency-Key.

{% code language="bash" title="Agent example" %}
curl -H "Idempotency-Key: req_123" https://api.example.com/v1/customers
{% /code %}
{% /visibility %}

{% visibility for="maintainers" %}
Maintainer note: sync OpenAPI schema after release.

{% callout type="warning" title="Maintainer checklist" %}
Run docs.check after updating the schema.
{% /callout %}
{% /visibility %}
`

    const readerOut = serializeMarkdocToMarkdown(md, { canMaintain: false })
    expect(readerOut).toContain('Shared paragraph visible to everyone.')
    expect(readerOut).toContain('Agent directive: always send Idempotency-Key.')
    expect(readerOut).toContain('Idempotency-Key: req_123')
    expect(readerOut).not.toContain(
      'Human-only interactive walkthrough tooltip.'
    )
    expect(readerOut).not.toContain(
      'Maintainer note: sync OpenAPI schema after release.'
    )
    expect(readerOut).not.toContain('Maintainer checklist')

    const maintainerOut = serializeMarkdocToMarkdown(md, { canMaintain: true })
    expect(maintainerOut).toContain('Shared paragraph visible to everyone.')
    expect(maintainerOut).toContain(
      'Agent directive: always send Idempotency-Key.'
    )
    expect(maintainerOut).toContain(
      'Maintainer note: sync OpenAPI schema after release.'
    )
    expect(maintainerOut).toContain('Maintainer checklist')
    // `for="humans"` is ALWAYS stripped on Markdown/AI exports
    expect(maintainerOut).not.toContain(
      'Human-only interactive walkthrough tooltip.'
    )
  })

  it('serializes allowlisted Markdoc tags cleanly and strips raw HTML / unknown tags', () => {
    const md = `
{% callout type="caution" title="Rate limits" %}
Back off exponentially on 429 responses.
{% /callout %}

{% rule id="rule-invoice-lock" name="Invoice lock" regions=["US", "GB"] status="specified" %}
Sequential invoice numbering uses a per-org lock.
{% /rule %}

{% errors title="Error codes" %}
{% error code="billing/locked" status=409 retryable=true %}
Retry after lock release.
{% /error %}
{% /errors %}

{% code-tabs title="Examples" %}
{% code language="bash" title="cURL" %}
curl -X POST https://api.example.com/v1/customers
{% /code %}
{% /code-tabs %}

<script>alert("xss")</script>

{% unknown-tag foo="bar" %}dropped{% /unknown-tag %}
`
    const readerOut = serializeMarkdocToMarkdown(md, { canMaintain: false })
    expect(readerOut).toContain('> **Caution: Rate limits**')
    expect(readerOut).toContain('**Invoice lock** (Applies in: US, GB)')
    expect(readerOut).not.toContain('[specified]')
    expect(readerOut).toContain(
      '- `billing/locked` (HTTP 409, retryable): Retry after lock release.'
    )
    expect(readerOut).toContain(
      '```bash\ncurl -X POST https://api.example.com/v1/customers\n```'
    )
    expect(readerOut).not.toContain('<script>')
    expect(readerOut).not.toContain('alert("xss")')
    expect(readerOut).not.toContain('unknown-tag')

    const maintainerOut = serializeMarkdocToMarkdown(md, { canMaintain: true })
    expect(maintainerOut).toContain(
      '**Invoice lock** (Applies in: US, GB) [specified]'
    )
  })
})

describe('docsPageMarkdown visibility, tier, and archive enforcement', () => {
  it('excludes archived pages (both lifecycle=archived and archivedAt timestamp)', () => {
    const byLifecycle = makeDetail({ lifecycle: 'archived' }, [
      { title: 'Overview', bodyMarkdown: 'Archived content.' },
    ])
    expect(
      isDocsPageExportable(byLifecycle, unitMetaFromPage(byLifecycle.page))
    ).toBe(false)
    expect(
      docsPageMarkdown(byLifecycle, unitMetaFromPage(byLifecycle.page))
    ).toBe('')

    const byTimestamp = makeDetail({ archivedAt: '2026-11-18T12:00:00Z' }, [
      { title: 'Overview', bodyMarkdown: 'Archived content.' },
    ])
    expect(
      isDocsPageExportable(byTimestamp, unitMetaFromPage(byTimestamp.page))
    ).toBe(false)
    expect(
      docsPageMarkdown(byTimestamp, unitMetaFromPage(byTimestamp.page))
    ).toBe('')
  })

  it('excludes non-internal page and section visibilities', () => {
    const customerPage = makeDetail({ visibility: 'customer' }, [
      { title: 'Overview', bodyMarkdown: 'Customer portal content.' },
    ])
    expect(
      isDocsPageExportable(customerPage, unitMetaFromPage(customerPage.page))
    ).toBe(false)
    expect(
      docsPageMarkdown(customerPage, unitMetaFromPage(customerPage.page))
    ).toBe('')

    const mixedSections = makeDetail({}, [
      { key: 'public', title: 'Overview', bodyMarkdown: 'Internal doc body.' },
      {
        key: 'customer-only',
        title: 'Customer portal notes',
        visibility: 'customer',
        bodyMarkdown: 'Should not appear.',
      },
    ])
    const out = docsPageMarkdown(
      mixedSections,
      unitMetaFromPage(mixedSections.page)
    )
    expect(out).toContain('Internal doc body.')
    expect(out).not.toContain('Customer portal notes')
    expect(out).not.toContain('Should not appear.')
  })

  it('strips maintainer-tier fields and sections for readers while keeping them for maintainers', () => {
    const detail = makeDetail(
      {
        unitKind: 'business-rule',
        unitKey: 'business-rule:invoice-numbering',
        unitStatus: 'documented',
      },
      [
        {
          key: 'fields',
          title: 'Fields',
          bodyMarkdown: [
            '```json',
            JSON.stringify({
              purpose: 'Assigns sequential invoice numbers per organization.',
              status: 'observed',
              openQuestions: ['Should voided invoices remain editable?'],
            }),
            '```',
          ].join('\n'),
        },
        {
          key: 'notes',
          title: 'Notes',
          bodyMarkdown:
            '{% visibility for="agents" %}Use idempotency keys.{% /visibility %}\n\n{% visibility for="maintainers" %}Verify ledger lock.{% /visibility %}',
        },
      ]
    )
    const unit = unitMetaFromPage(detail.page)
    const readerOut = docsPageMarkdown(detail, unit, { canMaintain: false })
    expect(readerOut).toContain(
      'Assigns sequential invoice numbers per organization.'
    )
    expect(readerOut).toContain('Use idempotency keys.')
    expect(readerOut).not.toContain('Should voided invoices remain editable?')
    expect(readerOut).not.toContain('Verify ledger lock.')

    const maintainerOut = docsPageMarkdown(detail, unit, { canMaintain: true })
    expect(maintainerOut).toContain('Should voided invoices remain editable?')
    expect(maintainerOut).toContain('Verify ledger lock.')
  })
})

describe('generated reference bodies through the Markdown export (F06)', () => {
  const samples: Record<(typeof DOC_GENERATOR_NAMES)[number], unknown> = {
    'error-catalog': {
      errors: [
        {
          code: 'a/b',
          domain: 'a',
          message: 'Bad input.',
          status: 400,
          retryable: false,
          owner: 'core',
          state: 'active',
        },
      ],
    },
    'mcp-tool-registry': {
      tools: [{ name: 'docs_check', description: 'Check docs.' }],
    },
    openapi: {
      title: 'Demo',
      operations: [
        { operationId: 'ping', method: 'get', path: '/ping', summary: 'Ping' },
      ],
    },
    typedoc: {
      package: '@876/demo',
      symbols: [{ name: 'ping', kind: 'function', signature: 'ping(): void' }],
    },
    cli: {
      bin: 'eight76',
      commands: [{ name: 'ping', description: 'Check connectivity.' }],
    },
    config: {
      schemas: [
        {
          name: 'App',
          properties: [{ key: 'PORT', type: 'number', default: 3000 }],
        },
      ],
    },
    schema: {
      models: [
        {
          name: 'Item',
          fields: [{ name: 'id', type: 'string', required: true }],
        },
      ],
    },
    'job-registry': {
      jobs: [
        {
          name: 'cleanup',
          schedule: '0 * * * *',
          description: 'Clean temp files.',
        },
      ],
    },
    storybook: {
      components: [
        {
          name: 'Button',
          stories: [{ name: 'primary', description: 'Primary button.' }],
        },
      ],
    },
  }

  for (const generator of DOC_GENERATOR_NAMES) {
    it(`${generator}: exports deterministically with no Markdoc tag left`, () => {
      const body = buildReferenceFormulaBody(generator, samples[generator])
      expect(body.length).toBeGreaterThan(0)
      const first = serializeMarkdocToMarkdown(body)
      const second = serializeMarkdocToMarkdown(body)
      expect(first).toBe(second)
      expect(first.length).toBeGreaterThan(0)
      expect(first).not.toContain('{% ')
    })
  }
})
