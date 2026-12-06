import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DOCS_TEMPLATES, type DocsUnitKind } from '@876/projects/contracts'

const tx = vi.hoisted(() => ({
  projectSource: {
    upsert: vi.fn(async () => ({ id: 'src_1' })),
  },
  docsProjectConfig: {
    upsert: vi.fn(),
    updateMany: vi.fn(),
    findFirst: vi.fn(),
  },
  docsPage: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    findFirstOrThrow: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  execution: { findFirst: vi.fn() },
  activityEvent: { count: vi.fn(), create: vi.fn() },
}))

const capturedBatches = vi.hoisted(() => [] as Array<{ patches: unknown[] }>)
const resolveForProject = vi.hoisted(() => vi.fn(async () => []))

vi.mock('../../../db/index.js', () => ({
  prisma: { $transaction: async (fn: (client: unknown) => unknown) => fn(tx) },
}))
vi.mock('../../preferences/index.js', () => ({
  resolveForProject,
}))
vi.mock('../docs.hierarchy.repository.js', () => ({
  lockDocsHierarchy: vi.fn(),
}))
vi.mock('../docs.unit-entity.js', () => ({
  unitContainerPath: () => 'apps/api',
  resolveUnitEntity: vi.fn(async () => ({ id: 'entity_1' })),
}))
vi.mock('../docs.unit-publication.repository.js', () => ({
  publishBatch: vi.fn(
    async (
      _org: string,
      _tenant: string,
      _project: string,
      _input: unknown,
      _fp: string,
      hooks: {
        prepare: (client: unknown) => Promise<{ patches: unknown[] }>
        finalize: (
          client: unknown,
          drafts: Array<{ pageId: string; revisionId: string }>
        ) => Promise<unknown>
      }
    ) => {
      const prepared = await hooks.prepare(tx)
      capturedBatches.push(prepared)
      return hooks.finalize(
        tx,
        prepared.patches.map(() => ({
          pageId: 'page_for_endpoint:apps/api/customers-create',
          revisionId: 'rev_1',
        }))
      )
    }
  ),
}))

import {
  DOCS_INVALID_MARKDOC_CODE,
  DOCS_UNIT_ESCALATION_LINE,
  lintDocsUnit,
  validateDocsUnitMarkdoc,
  type DocsUnitLintInput,
} from '../docs.content-contracts.js'
import { writeBatch } from '../docs.units.repository.js'

function stubPages() {
  tx.docsProjectConfig.findFirst.mockResolvedValue(null)
  tx.docsPage.findFirst.mockResolvedValue(null)
  tx.docsPage.create.mockResolvedValue({ id: 'parent_1' })
  tx.docsPage.findFirstOrThrow.mockImplementation(async ({ where }) => ({
    id: `page_for_${where.OR[0].unitKey}`,
  }))
  tx.docsPage.update.mockImplementation(async ({ where, data }) => ({
    id: where.id,
    ...data,
  }))
}

const VALID_MARKDOC_ENDPOINT_BODY = `{% endpoint method="POST" path="/v1/customers" auth="Secret API key with customers:write" dataScope="Current organization" %}
Creates a customer profile for billing and invoicing.

{% attribute name="email" type="string" required=true in="body" %}
Customer email address, up to 512 characters.
{% /attribute %}

{% returns status=201 type="Customer" %}Returns the created Customer object.{% /returns %}
{% /endpoint %}`

const validEndpointUnit = {
  unitKey: 'endpoint:apps/api/customers-create',
  kind: 'endpoint' as const,
  title: 'Create a customer',
  summary: 'Creates a customer profile for billing and invoicing.',
  fields: {
    method: 'POST',
    path: '/v1/customers',
  },
  sections: [
    {
      heading: 'Parameters',
      markdown: VALID_MARKDOC_ENDPOINT_BODY,
    },
  ],
  sources: [{ path: 'apps/api/src/modules/customers/routes.ts', hash: 'abc' }],
  confidence: 'observed' as const,
}

beforeEach(() => {
  vi.clearAllMocks()
  capturedBatches.length = 0
})

describe('docs.write Markdoc refusal and passthrough (writeBatch)', () => {
  it('refuses invalid Markdoc with error code docs/invalid-markdoc and teaching errors without storing the invalid unit', async () => {
    stubPages()
    const invalidUnit = {
      ...validEndpointUnit,
      unitKey: 'endpoint:apps/api/customers-bad',
      sections: [
        {
          heading: 'Parameters',
          markdown: [
            'Creates a customer.',
            '{% bogus foo="bar" %}Bad tag{% /bogus %}',
            '{% callout type="note" style="color:red" onclick="x()" %}Styled{% /callout %}',
            '<div>raw html</div>',
          ].join('\n'),
        },
        {
          heading: 'Errors',
          markdown: '{% if true %}No conditionals{% /if %}',
        },
      ],
    }

    const result = await writeBatch('org_1', 'tenant_1', 'proj_1', {
      batchId: 'batch_markdoc_mixed',
      units: [invalidUnit, validEndpointUnit],
    })

    // Valid sibling unit is still stored.
    expect(result.published.map((entry) => entry.unitKey)).toEqual([
      validEndpointUnit.unitKey,
    ])
    // Invalid unit is refused with `docs/invalid-markdoc` and never touches page storage.
    expect(result.errors).toHaveLength(1)
    expect(result.errors[0]).toMatchObject({
      unitKey: invalidUnit.unitKey,
      code: DOCS_INVALID_MARKDOC_CODE,
      httpStatus: 422,
    })
    const message = result.errors[0]!.message
    expect(message).toContain('[Parameters] Line 2:')
    expect(message).toContain('{% bogus %}')
    expect(message).toContain('[Parameters] Line 3:')
    expect(message).toContain('style')
    expect(message).toContain('onclick')
    expect(message).toContain('[Parameters] Line 4:')
    expect(message).toContain('<div>')
    expect(message).toContain('[Errors] Line 1:')
    expect(message).toContain('{% if %}')

    expect(
      tx.docsPage.findFirst.mock.calls.some(
        ([args]) => args.where.unitKey === invalidUnit.unitKey
      )
    ).toBe(false)
  })

  it('stores valid Markdoc content completely unchanged', async () => {
    stubPages()
    const result = await writeBatch('org_1', 'tenant_1', 'proj_1', {
      batchId: 'batch_markdoc_valid',
      units: [validEndpointUnit],
    })

    expect(result.errors).toEqual([])
    expect(result.published).toHaveLength(1)
    expect(result.published[0]!.unitKey).toBe(validEndpointUnit.unitKey)

    // Verify exact byte-for-byte preservation of the Markdoc section markdown.
    expect(capturedBatches).toHaveLength(1)
    const patch = capturedBatches[0]!.patches[0] as {
      sections: Array<{ key: string; bodyMarkdown: string }>
    }
    const authoredSection = patch.sections.find((s) => s.key === 'section-1')
    expect(authoredSection?.bodyMarkdown).toBe(VALID_MARKDOC_ENDPOINT_BODY)
  })

  it('records docs/invalid-markdoc refusals on the Execution and escalates on the second refusal', async () => {
    stubPages()
    tx.execution.findFirst.mockResolvedValue({ id: 'exec_markdoc' })
    tx.activityEvent.count.mockResolvedValueOnce(0).mockResolvedValueOnce(1)

    const badUnit = {
      ...validEndpointUnit,
      unitKey: 'endpoint:apps/api/customers-broken',
      sections: [
        {
          heading: 'Parameters',
          markdown:
            '{% endpoint method="GET" %}\nMissing path and auth.\n{% /endpoint %}',
        },
      ],
    }

    const first = await writeBatch('org_1', 'tenant_1', 'proj_1', {
      batchId: 'batch_md_1',
      executionId: 'exec_markdoc',
      units: [badUnit],
    })
    expect(first.errors[0]?.code).toBe('docs/invalid-markdoc')
    expect(first.errors[0]?.escalation).toBeUndefined()

    const second = await writeBatch('org_1', 'tenant_1', 'proj_1', {
      batchId: 'batch_md_2',
      executionId: 'exec_markdoc',
      units: [badUnit],
    })
    expect(second.errors[0]?.code).toBe('docs/invalid-markdoc')
    expect(second.errors[0]?.escalation).toBe(DOCS_UNIT_ESCALATION_LINE)
    expect(
      tx.activityEvent.create.mock.calls[0]?.[0].data.metadata
    ).toMatchObject({
      unitKey: badUnit.unitKey,
      ruleIds: expect.arrayContaining(['docs/invalid-markdoc']),
    })
  })

  it('validateDocsUnitMarkdoc returns structured per-section teaching errors and ignores the fields section', () => {
    const errors = validateDocsUnitMarkdoc({
      sections: [
        {
          key: 'fields',
          heading: 'Structured fields',
          bodyMarkdown: '<div>ignored</div>',
        },
        {
          heading: 'Steps',
          markdown:
            '{% steps %}\n{% step %}Missing title.{% /step %}\n{% /steps %}',
        },
      ],
    })
    expect(errors).toHaveLength(1)
    expect(errors[0]).toMatchObject({
      section: 'Steps',
      code: 'missing-attribute',
      tag: 'step',
      line: 2,
    })
    expect(errors[0]!.message).toContain('title=')
  })
})

describe('DW-02 and DW-08 Markdoc checks in lintDocsUnit (spec §4.1)', () => {
  const lintUnit = (unit: DocsUnitLintInput & { kind: DocsUnitKind }) =>
    lintDocsUnit(unit, DOCS_TEMPLATES[unit.kind], 'basic')

  it('DW-02 catches secrets inside {% code %}, Markdoc tag attributes, and secret=true attribute defaults while permitting <SECRET_VALUE>', () => {
    const inCode = lintUnit({
      unitKey: 'endpoint:apps/api/customers',
      kind: 'endpoint',
      title: 'Create a customer',
      summary: 'Creates a customer profile.',
      fields: {},
      sections: [
        {
          heading: 'Examples',
          markdown: `{% code language="bash" %}
curl -H "Authorization: Bearer sk_live_51HabcdefGhijkl" https://api.example.org/v1/customers
{% /code %}`,
        },
      ],
    })
    expect(inCode.find((f) => f.ruleId === 'DW-02')).toMatchObject({
      severity: 'error',
      section: 'Examples',
    })

    const inAttr = lintUnit({
      unitKey: 'endpoint:apps/api/customers',
      kind: 'endpoint',
      title: 'Create a customer',
      summary: 'Creates a customer profile.',
      fields: {},
      sections: [
        {
          heading: 'Parameters',
          markdown: `{% endpoint method="POST" path="/v1/customers" auth="ghp_1234567890abcdefghij1234" %}
Creates a customer.
{% /endpoint %}`,
        },
      ],
    })
    expect(inAttr.find((f) => f.ruleId === 'DW-02')).toMatchObject({
      severity: 'error',
      section: 'Parameters',
    })

    const secretDefault = lintUnit({
      unitKey: 'config:apps/api/mail',
      kind: 'config',
      title: 'Mail configuration',
      summary: 'Mail service configuration settings.',
      fields: {},
      sections: [
        {
          heading: 'Keys',
          markdown: `{% attribute name="MAIL_SECRET" type="string" secret=true default="my-live-token" %}
Signing secret for outbound email.
{% /attribute %}`,
        },
      ],
    })
    expect(secretDefault.find((f) => f.ruleId === 'DW-02')).toMatchObject({
      severity: 'error',
      section: 'Keys',
    })

    const safePlaceholder = lintUnit({
      unitKey: 'config:apps/api/mail',
      kind: 'config',
      title: 'Mail configuration',
      summary: 'Mail service configuration settings.',
      fields: {},
      sections: [
        {
          heading: 'Keys',
          markdown: `{% attribute name="MAIL_SECRET" type="string" secret=true default="<SECRET_VALUE>" %}
Signing secret for outbound email.
{% /attribute %}`,
        },
      ],
    })
    expect(safePlaceholder.find((f) => f.ruleId === 'DW-02')).toBeUndefined()
  })

  it('DW-08 permits paths and symbols inside {% source %}, {% under-the-hood %}, and {% code %} on Guides/Reference pages', () => {
    const findings = lintUnit({
      unitKey: 'endpoint:apps/api/invoices',
      kind: 'endpoint',
      title: 'Create an invoice',
      summary: 'Creates a draft invoice for a customer.',
      fields: { method: 'POST', path: '/v1/invoices' },
      sections: [
        {
          heading: 'Parameters',
          markdown: `Creates a draft invoice in the active workspace.

{% source path="apps/api/src/modules/invoices/service.ts" symbol="createInvoice" line=42 role="enforcer" /%}

{% code language="ts" %}
const inv = await client.invoices.create({ customerId: 'cus_1' }) // apps/api/src/modules/invoices/service.ts
{% /code %}

{% under-the-hood title="Under the hood" targetEntity="module:apps/api/invoices" %}
Allocation runs inside apps/api/src/modules/invoices/repository.ts via allocateNumber().
{% source path="apps/api/src/modules/invoices/repository.ts" symbol="allocateNumber" /%}
{% /under-the-hood %}`,
        },
      ],
    }).filter((f) => f.ruleId === 'DW-08')

    expect(findings).toEqual([])
  })

  it('DW-08 refuses raw paths and symbols inside {% callout %} and {% steps %} on Guides/Reference pages', () => {
    const calloutFindings = lintUnit({
      unitKey: 'how-to:apps/api/send-reminders',
      kind: 'how-to',
      title: 'Send invoice reminders',
      summary: 'Sends overdue invoice reminders to customers.',
      fields: {},
      sections: [
        {
          heading: 'Steps',
          markdown: `{% callout type="caution" title="Reminder engine" %}
Checks apps/api/src/modules/invoices/reminders.service.ts before dispatching.
{% /callout %}`,
        },
      ],
    }).filter((f) => f.ruleId === 'DW-08')

    expect(calloutFindings).toHaveLength(1)
    expect(calloutFindings[0]).toMatchObject({
      ruleId: 'DW-08',
      severity: 'error',
      section: 'Steps',
      match: 'apps/api/src/modules/invoices/reminders.service.ts',
    })

    const stepsFindings = lintUnit({
      unitKey: 'how-to:apps/api/send-reminders',
      kind: 'how-to',
      title: 'Send invoice reminders',
      summary: 'Sends overdue invoice reminders to customers.',
      fields: {},
      sections: [
        {
          heading: 'Steps',
          markdown: `{% steps %}
{% step title="Evaluate reminders" %}
Call evaluateReminders() to queue reminder notifications.
{% /step %}
{% /steps %}`,
        },
      ],
    }).filter((f) => f.ruleId === 'DW-08')

    expect(stepsFindings).toHaveLength(1)
    expect(stepsFindings[0]).toMatchObject({
      ruleId: 'DW-08',
      severity: 'error',
      section: 'Steps',
      match: 'evaluateReminders()',
    })
  })

  it('DW-08 exempts maintainer kinds everywhere, and exempts newly added Internals/Operations kinds only in section bodies (still refusing paths in title and summary)', () => {
    const maintainerPages: Array<{
      kind: DocsUnitKind
      title: string
      heading: string
    }> = [
      {
        kind: 'module',
        title: 'apps/api/src/modules/invoices/service.ts',
        heading: 'Purpose',
      },
      {
        kind: 'symbol',
        title: 'runSweep() in reminders.service.ts',
        heading: 'Purpose',
      },
      {
        kind: 'runbook',
        title: 'Recover reminders.service.ts',
        heading: 'Overview',
      },
    ]

    for (const page of maintainerPages) {
      const findings = lintUnit({
        unitKey: `${page.kind}:apps/api/test`,
        kind: page.kind,
        title: page.title,
        summary: 'Operates on apps/api/src/modules/invoices/service.ts.',
        fields: {},
        sections: [
          {
            heading: page.heading,
            markdown: `{% callout type="note" %}
Implemented in apps/api/src/modules/invoices/service.ts via runSweep().
{% /callout %}`,
          },
        ],
      }).filter((f) => f.ruleId === 'DW-08')

      expect(
        findings,
        `Expected full DW-08 exemption for maintainer kind ${page.kind}`
      ).toEqual([])
    }

    const internalsAndOpsPages: Array<{
      kind: DocsUnitKind
      title: string
      fields?: Record<string, unknown>
      heading: string
    }> = [
      {
        kind: 'architecture',
        title: 'Billing architecture',
        heading: 'Overview',
      },
      {
        kind: 'decision',
        title: 'Markdoc rendering pipeline',
        heading: 'Context',
      },
      { kind: 'job', title: 'Reminder sweep job', heading: 'Overview' },
      { kind: 'config', title: 'Invoice configuration', heading: 'Keys' },
      {
        kind: 'metric',
        title: 'Invoice payment latency',
        heading: 'Definition',
      },
      {
        kind: 'analytics-report',
        title: 'Monthly revenue report',
        heading: 'Overview',
      },
      {
        kind: 'endpoint',
        title: 'Sync billing state',
        fields: { audience: 'internal' },
        heading: 'Parameters',
      },
    ]

    for (const page of internalsAndOpsPages) {
      // A file path/symbol in a section body passes DW-08.
      const bodyFindings = lintUnit({
        unitKey: `${page.kind}:apps/api/test`,
        kind: page.kind,
        title: page.title,
        summary: 'Describes billing state synchronization behavior.',
        fields: page.fields ?? {},
        sections: [
          {
            heading: page.heading,
            markdown: `{% callout type="note" %}
Implemented in apps/api/src/modules/invoices/service.ts via runSweep().
{% /callout %}`,
          },
        ],
      }).filter((f) => f.ruleId === 'DW-08')

      expect(
        bodyFindings,
        `Expected DW-08 body exemption for ${page.kind}`
      ).toEqual([])

      // A file path in title is still refused with DW-08 error.
      const titleFindings = lintUnit({
        unitKey: `${page.kind}:apps/api/test`,
        kind: page.kind,
        title: 'Inspect apps/api/src/modules/invoices/service.ts',
        summary: 'Describes billing state synchronization behavior.',
        fields: page.fields ?? {},
        sections: [
          {
            heading: page.heading,
            markdown: 'Plain overview prose.',
          },
        ],
      }).filter((f) => f.ruleId === 'DW-08')

      expect(
        titleFindings,
        `Expected DW-08 title refusal for ${page.kind}`
      ).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            ruleId: 'DW-08',
            severity: 'error',
            section: 'title',
            match: 'apps/api/src/modules/invoices/service.ts',
          }),
        ])
      )

      // A file path in summary is still refused with DW-08 error.
      const summaryFindings = lintUnit({
        unitKey: `${page.kind}:apps/api/test`,
        kind: page.kind,
        title: page.title,
        summary: 'Operates on apps/api/src/modules/invoices/service.ts.',
        fields: page.fields ?? {},
        sections: [
          {
            heading: page.heading,
            markdown: 'Plain overview prose.',
          },
        ],
      }).filter((f) => f.ruleId === 'DW-08')

      expect(
        summaryFindings,
        `Expected DW-08 summary refusal for ${page.kind}`
      ).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            ruleId: 'DW-08',
            severity: 'error',
            section: 'summary',
            match: 'apps/api/src/modules/invoices/service.ts',
          }),
        ])
      )
    }
  })

  it('DW-10 counts {% step %} tags in quickstarts and recognizes {% code language="..." %} examples', () => {
    const quickstartFindings = lintDocsUnit(
      {
        unitKey: 'quickstart:apps/api/start',
        kind: 'quickstart',
        title: 'Start the billing API',
        summary: 'Runs the billing API locally in two steps.',
        fields: {},
        sections: [
          {
            heading: 'Steps',
            markdown: `{% steps %}
{% step title="Install dependencies" %}
Run the package install command.
{% code language="bash" %}
pnpm install
{% /code %}
{% /step %}
{% step title="Start the server" %}
Start the local development server.
{% /step %}
{% /steps %}`,
          },
          {
            heading: 'Result',
            markdown: 'The server starts listening on port 4000.',
          },
        ],
      },
      DOCS_TEMPLATES.quickstart,
      'standard'
    ).filter((f) => f.ruleId === 'DW-10')

    expect(quickstartFindings).toEqual([])
  })
})
