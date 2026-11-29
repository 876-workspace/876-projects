import { describe, expect, it } from 'vitest'
import {
  DOCS_TEMPLATES,
  type DocsDepth,
  type DocsUnitKind,
} from '@876/projects/contracts'
import {
  DOCS_UNIT_ESCALATION_LINE,
  lintDocsUnit,
  lintUnitWarnings,
  type DocsUnitLintInput,
} from '../docs.content-contracts.js'

type Unit = DocsUnitLintInput & { kind: DocsUnitKind }

/** A concept page that passes every check at `basic`. */
const clean: Unit = {
  unitKey: 'concept:apps/api/reminders',
  kind: 'concept',
  title: 'How invoice reminders work',
  summary: 'Explains when a customer receives an invoice reminder.',
  fields: {},
  sections: [
    {
      heading: 'Definition',
      markdown:
        'A reminder is an email that tells a customer an invoice is overdue.',
    },
  ],
}

function lint(overrides: Partial<Unit> = {}, depth: DocsDepth = 'basic') {
  const unit = { ...clean, ...overrides }
  return lintDocsUnit(unit, DOCS_TEMPLATES[unit.kind], depth)
}
const rules = (overrides: Partial<Unit> = {}, depth: DocsDepth = 'basic') =>
  lint(overrides, depth).map((finding) => finding.ruleId)
const section = (heading: string, markdown: string) => ({ heading, markdown })

describe('lintDocsUnit', () => {
  it('returns nothing for a clean page', () => {
    expect(lint()).toEqual([])
  })

  it('returns the finding shape with errors before warnings', () => {
    const findings = lint({
      title: 'GET /api/delivery/fleet',
      sections: [section('Definition', 'We send reminders.')],
    })
    expect(findings[0]).toEqual({
      unitKey: 'concept:apps/api/reminders',
      ruleId: 'DW-06e',
      section: 'title',
      severity: 'error',
      match: 'GET',
      message:
        'Title "GET /api/delivery/fleet" names an HTTP method or path. Title the page by what it does, for example "Retrieve fleet status", and keep the method and path in the method and path fields.',
      fixHint: expect.any(String),
    })
    const severities = findings.map((finding) => finding.severity)
    expect(severities.lastIndexOf('error')).toBeLessThan(
      severities.indexOf('warning')
    )
  })

  describe('DW-01 work artifacts (error)', () => {
    it('passes durable prose', () => {
      expect(rules()).not.toContain('DW-01')
    })
    it('refuses checklists and plan headings', () => {
      const findings = lint({
        sections: [
          section('Definition', '- [ ] Wire the reminder job'),
          section('Phase 2', 'Reminders.'),
        ],
      }).filter((finding) => finding.ruleId === 'DW-01')
      expect(findings.map((finding) => finding.severity)).toEqual([
        'error',
        'error',
      ])
    })
  })

  describe('DW-02 secrets (error)', () => {
    it('passes placeholders', () => {
      expect(
        rules({
          sections: [
            section(
              'Examples',
              '```bash\ncurl -H "Authorization: Bearer <YOUR_API_KEY>"\n```'
            ),
          ],
        })
      ).not.toContain('DW-02')
    })
    it('refuses a live key, even inside fenced code, with the installed message', () => {
      const [finding] = lint({
        sections: [
          section(
            'Examples',
            '```bash\nexport KEY=sk_live_51HabcdefGhijkl\n```'
          ),
        ],
      }).filter((f) => f.ruleId === 'DW-02')
      expect(finding).toMatchObject({
        severity: 'error',
        section: 'Examples',
        message:
          'This looks like a secret ("sk_live_…"). Replace it with a placeholder such as <YOUR_API_KEY>. Never write real credentials in documentation.',
      })
    })
    it('refuses a value on a secret configuration key', () => {
      const findings = lint({
        kind: 'config',
        unitKey: 'config:apps/api/env',
        title: 'Reminder settings',
        fields: {
          keys: [
            {
              name: 'MAIL_TOKEN',
              type: 'string',
              secret: true,
              default: 'abc123secret',
              description: 'The token used to send reminder email.',
            },
          ],
        },
        sections: [section('Keys', 'Settings that control reminders.')],
      })
      expect(findings.find((f) => f.ruleId === 'DW-02')).toMatchObject({
        section: 'keys',
        severity: 'error',
      })
    })
  })

  describe('DW-03 missing fields (warning)', () => {
    it('passes when required fields are present', () => {
      const required = Object.fromEntries(
        DOCS_TEMPLATES.concept.fields
          .filter((field) => field.level !== 'extensive' && !field.optional)
          .map((field) => [field.name, 'A complete answer for readers.'])
      )
      expect(rules({ fields: required }, 'standard')).not.toContain('DW-03')
    })
    it('warns with the missing field names', () => {
      const finding = lint({}, 'standard').find((f) => f.ruleId === 'DW-03')
      expect(finding).toMatchObject({ severity: 'warning', section: 'fields' })
      expect(finding!.message).toMatch(
        /^Missing or invalid fields for depth "standard": /
      )
    })
  })

  describe('DW-04 placeholders (warning)', () => {
    it('passes real text', () => {
      expect(rules()).not.toContain('DW-04')
    })
    it('warns on TBD sections and short "See" pointers', () => {
      const findings = lint({
        sections: [
          section('Definition', 'TBD'),
          section('Examples', 'See fields.'),
        ],
      }).filter((f) => f.ruleId === 'DW-04')
      expect(findings.map((f) => [f.section, f.severity])).toEqual([
        ['Definition', 'warning'],
        ['Examples', 'warning'],
      ])
    })
  })

  describe('DW-05 change notes (warning)', () => {
    it('passes present-tense prose and skips decision records', () => {
      expect(rules()).not.toContain('DW-05')
      expect(
        rules({
          kind: 'decision',
          unitKey: 'decision:apps/api/d1',
          title: 'Reminders use email',
          sections: [section('Context', 'Previously reminders were manual.')],
        })
      ).not.toContain('DW-05')
    })
    it('warns on change narration and ticket references', () => {
      const findings = lint({
        sections: [
          section('Definition', 'Reminders were added in PROJ-238 as before.'),
        ],
      }).filter((f) => f.ruleId === 'DW-05')
      expect(findings.map((f) => f.match).sort()).toEqual(
        ['PROJ-238', 'as before', 'were added'].sort()
      )
    })
    it('does not read encodings or standards as tickets', () => {
      expect(
        rules({
          sections: [
            section('Definition', 'Dates use ISO-8601 in UTF-8 text.'),
          ],
        })
      ).not.toContain('DW-05')
    })
  })

  describe('DW-06e methods and paths in titles (error)', () => {
    it('passes a title written as an operation', () => {
      expect(
        rules({
          kind: 'endpoint',
          unitKey: 'endpoint:apps/api/fleet',
          title: 'Retrieve fleet status',
        })
      ).not.toContain('DW-06e')
    })
    it('refuses a method, a path, or either in sidebarLabel', () => {
      expect(rules({ title: 'GET guidance version' })).toContain('DW-06e')
      expect(rules({ title: 'Fleet at /api/delivery/fleet' })).toContain(
        'DW-06e'
      )
      expect(
        lint({ fields: { sidebarLabel: 'POST reminders' } }).find(
          (f) => f.ruleId === 'DW-06e'
        )
      ).toMatchObject({ section: 'sidebarLabel', severity: 'error' })
    })
    it('allows verbs in sentence case', () => {
      expect(
        rules({
          kind: 'endpoint',
          unitKey: 'endpoint:apps/api/x',
          title: 'Delete a draft invoice',
        })
      ).not.toContain('DW-06e')
    })
    it('refuses file and folder paths as titles for every kind, including module, with a teaching message', () => {
      const pathTitles: Array<[DocsUnitKind, string]> = [
        ['module', 'apps/invoice-web/src/features/invoices'],
        ['module', 'apps/api'],
        ['symbol', './packages/billing/src/invoices.ts'],
        ['runbook', '../scripts/deploy.sh'],
        ['concept', 'billing/invoices/create'],
        ['feature', 'billing/invoices'],
        ['endpoint', 'invoice.service.ts'],
        ['module', 'src\\features\\docs'],
        ['overview', 'Guide for schema.prisma'],
      ]
      for (const [kind, title] of pathTitles) {
        const finding = lint({
          kind,
          unitKey: `${kind}:apps/api/x`,
          title,
          sections: [],
        }).find((f) => f.ruleId === 'DW-06e')
        expect(finding, `${kind}: ${title}`).toMatchObject({
          ruleId: 'DW-06e',
          severity: 'error',
          section: 'title',
        })
        expect(finding?.message, `${kind}: ${title}`).toContain(
          'file or folder path'
        )
        expect(finding?.message, `${kind}: ${title}`).toContain('sources')
      }
      expect(
        lint({
          kind: 'module',
          unitKey: 'module:apps/api/x',
          title: 'Billing module',
          fields: { sidebarLabel: 'apps/api/billing' },
          sections: [],
        }).find((f) => f.ruleId === 'DW-06e')
      ).toMatchObject({ section: 'sidebarLabel', severity: 'error' })
    })
    it('does not flag plain slash pairs or dotted product names as file paths', () => {
      for (const title of [
        'Next.js app router',
        'Node.js runtime settings',
        'Read/write permissions',
        'CI/CD pipeline',
        'HTTP/2 connections',
        'OAuth/OIDC sign-in',
      ]) {
        expect(rules({ title }), title).not.toContain('DW-06e')
      }
    })
  })

  describe('DW-06 title shape and words (warning)', () => {
    it('passes each kind written in its shape', () => {
      const shaped: Array<[DocsUnitKind, string]> = [
        ['how-to', 'Send invoice reminders'],
        ['data-model', 'The Invoice object'],
        ['endpoint', 'Create an invoice'],
        ['sdk-method', 'Create a client'],
        ['workflow', 'How invoices work'],
      ]
      for (const [kind, title] of shaped)
        expect(
          rules({ kind, unitKey: `${kind}:apps/api/x`, title, sections: [] })
        ).not.toContain('DW-06')
    })
    it('warns with the installed message, kind rule and example', () => {
      const finding = lint({
        kind: 'how-to',
        unitKey: 'how-to:apps/api/x',
        title: 'Configuring reminders',
        sections: [],
      }).find((f) => f.ruleId === 'DW-06')
      expect(finding).toMatchObject({
        severity: 'warning',
        message:
          'Title "Configuring reminders" does not match the shape for a how-to page. Guides start with a verb, in sentence case. For example: "Send invoice reminders".',
      })
    })
    it('warns on banned words, identifiers, capitals and length', () => {
      expect(
        lint({ title: 'Execution rule evaluator' }).find(
          (f) => f.ruleId === 'DW-06'
        )?.match
      ).toBe('evaluator')
      expect(
        lint({ title: 'How registerExtensionResources works' }).find(
          (f) => f.ruleId === 'DW-06'
        )?.match
      ).toBe('registerExtensionResources')
      expect(
        lint({ title: 'How AUTH works' }).find((f) => f.ruleId === 'DW-06')
          ?.match
      ).toBe('AUTH')
      expect(rules({ title: 'How the API and SDK work' })).not.toContain(
        'DW-06'
      )
      expect(rules({ title: `How ${'reminder '.repeat(8)}work` })).toContain(
        'DW-06'
      )
    })
  })

  describe('DW-07 lede and rule length (warning)', () => {
    const rule = (text: string) =>
      rules({
        kind: 'business-rule',
        unitKey: 'business-rule:apps/api/r',
        title: 'Overdue invoice reminders',
        fields: { rule: text },
        sections: [],
      })
    it('passes a rule of two sentences', () => {
      expect(
        rule('An unpaid invoice gets a reminder. Reminders stop at three.')
      ).not.toContain('DW-07')
    })
    it('warns on a rule over 2 sentences or 45 words', () => {
      expect(rule('One reminder. Then another. Then a third.')).toContain(
        'DW-07'
      )
      expect(rule(`Reminders ${'go out '.repeat(23)}weekly.`)).toContain(
        'DW-07'
      )
    })
  })

  describe('DW-08 code in reader text', () => {
    const rule = (
      fields: Record<string, unknown>,
      sections = [section('Rule', 'Overdue invoices get a reminder.')]
    ) =>
      lint({
        kind: 'business-rule',
        unitKey: 'business-rule:apps/api/r',
        title: 'Overdue invoice reminders',
        fields,
        sections,
      }).filter((f) => f.ruleId === 'DW-08')
    it('passes plain words, and paths in detail-tier fields', () => {
      expect(
        rule({
          rule: 'Overdue invoices get a reminder.',
          enforcedAt: ['apps/api/src/reminders/service.ts#evaluate'],
        })
      ).toEqual([])
    })
    it('refuses a path in purpose with the installed message', () => {
      expect(
        rule({ purpose: 'Runs in apps/api/src/reminders/service.ts.' })[0]
      ).toMatchObject({
        severity: 'error',
        section: 'purpose',
        match: 'apps/api/src/reminders/service.ts',
        message:
          'purpose contains code or a file reference ("apps/api/src/reminders/service.ts"). Readers may not read code. Describe what it does in words, and put "apps/api/src/reminders/service.ts" in sources, enforcedAt or thrownBy.',
      })
    })
    it('refuses code in rule and summary', () => {
      expect(
        rule({
          rule: "reminderService.evaluate() checks invoice.status === 'open'.",
        })[0]?.severity
      ).toBe('error')
      expect(
        lint({ summary: 'Validated with z.object({ id: z.string() }).' }).find(
          (f) => f.ruleId === 'DW-08'
        )
      ).toMatchObject({ section: 'summary', severity: 'error' })
    })
    it("warns in other reader sections and skips How it's built", () => {
      const findings = rule({}, [
        section('What the user sees', 'The banner comes from banner.tsx.'),
        section("How it's built", 'apps/api/src/reminders/service.ts'),
      ])
      expect(findings.map((f) => [f.section, f.severity])).toEqual([
        ['What the user sees', 'warning'],
      ])
    })
    it('never reads code inside fences', () => {
      expect(
        rule({}, [
          section(
            'Worked example',
            'Invoice INV-0042 for JMD 25,000.\n```ts\nreminderService.evaluate(invoice) // apps/api/src/reminders/service.ts\n```'
          ),
        ])
      ).toEqual([])
    })
  })

  describe('DW-09 parameters (warning)', () => {
    const endpoint = (params: unknown[]) =>
      lint({
        kind: 'endpoint',
        unitKey: 'endpoint:apps/api/send',
        title: 'Send an invoice',
        fields: { params },
        sections: [],
      }).filter((f) => f.ruleId === 'DW-09')
    it('passes a typed parameter with a sentence', () => {
      expect(
        endpoint([
          {
            name: 'invoice',
            in: 'path',
            type: 'string',
            required: true,
            description: 'The ID of the invoice to send.',
          },
        ])
      ).toEqual([])
    })
    it('warns on a missing type or a short description', () => {
      expect(
        endpoint([{ name: 'invoice', description: 'invoice' }]).map(
          (f) => f.match
        )
      ).toEqual(['invoice'])
    })
  })

  describe('DW-10 examples (warning)', () => {
    it('passes a business rule with a numeric worked example', () => {
      expect(
        rules(
          {
            kind: 'business-rule',
            unitKey: 'business-rule:apps/api/r',
            title: 'Overdue invoice reminders',
            fields: {
              workedExample: 'Invoice INV-0042 for JMD 25,000 is due 1 March.',
            },
            sections: [],
          },
          'standard'
        )
      ).not.toContain('DW-10')
    })
    it('warns on a business rule without numbers and an SDK method without a tagged block', () => {
      expect(
        rules(
          {
            kind: 'business-rule',
            unitKey: 'business-rule:apps/api/r',
            title: 'Overdue invoice reminders',
            fields: { workedExample: 'An invoice is late.' },
            sections: [],
          },
          'standard'
        )
      ).toContain('DW-10')
      expect(
        rules(
          {
            kind: 'sdk-method',
            unitKey: 'sdk-method:sdk/x',
            title: 'Create a client',
            sections: [section('Examples', '```\nclient()\n```')],
          },
          'standard'
        )
      ).toContain('DW-10')
    })
    it('warns on a thin quickstart', () => {
      expect(
        rules({
          kind: 'quickstart',
          unitKey: 'quickstart:apps/api/q',
          title: 'Run the API',
          fields: { steps: ['Run it'], result: 'It runs.' },
          sections: [],
        })
      ).toContain('DW-10')
    })
  })

  describe('DW-11 headings (error)', () => {
    it("passes the kind's headings and How it's built", () => {
      expect(
        rules({
          sections: [
            section(
              'Definition',
              'A reminder is an email for overdue invoices.'
            ),
            section("How it's built", 'A daily job.'),
          ],
        })
      ).not.toContain('DW-11')
    })
    it('refuses another heading with the installed message', () => {
      expect(
        lint({
          sections: [section('Implementation notes', 'A job runs daily.')],
        }).find((f) => f.ruleId === 'DW-11')
      ).toMatchObject({
        severity: 'error',
        message:
          'Heading "Implementation notes" is not one of this page kind\'s headings: Definition, Invariants, Relationships, Examples. Move the text under the closest of them.',
      })
    })
    it('lets workflows add a section per status and integrations name the provider', () => {
      expect(
        rules({
          kind: 'workflow',
          unitKey: 'workflow:apps/api/w',
          title: 'How invoices work',
          sections: [section('Draft', 'A draft invoice can still change.')],
        })
      ).not.toContain('DW-11')
      expect(
        rules({
          kind: 'integration',
          unitKey: 'integration:apps/api/g',
          title: 'Google',
          sections: [
            section('Connect Google', 'Open Settings and choose Connect.'),
          ],
        })
      ).not.toContain('DW-11')
    })
  })

  describe('DW-12 heading structure (warning)', () => {
    it('passes ### subsections in template order', () => {
      expect(
        rules({
          sections: [
            section(
              'Definition',
              'A reminder is an email.\n### Channels\nEmail only.'
            ),
            section('Examples', 'One reminder for INV-1.'),
          ],
        })
      ).not.toContain('DW-12')
    })
    it('warns on order, H1, skipped levels and duplicates', () => {
      const matches = lint({
        sections: [
          section('Examples', 'One reminder for each overdue invoice.'),
          section(
            'Definition',
            '# Reminders\nA reminder is an email.\n#### Deep\nText.'
          ),
          section('Definition', 'Again.'),
        ],
      })
        .filter((f) => f.ruleId === 'DW-12')
        .map((f) => f.message.match(/\((\w+)\)/)?.[1])
      expect(matches.sort()).toEqual(
        ['MD001', 'MD024', 'MD025', 'order'].sort()
      )
    })
  })

  describe('DW-13 repeats (warning)', () => {
    it('passes distinct prose', () => {
      expect(rules()).not.toContain('DW-13')
    })
    it('warns when a section repeats the summary', () => {
      expect(
        lint({
          sections: [
            section(
              'Definition',
              'Explains when a customer receives an invoice reminder.'
            ),
          ],
        }).find((f) => f.ruleId === 'DW-13')
      ).toMatchObject({ match: 'summary', severity: 'warning' })
    })
  })

  describe('DW-14 style (warning)', () => {
    it('passes present tense in the third person', () => {
      expect(rules()).not.toContain('DW-14')
    })
    it('warns on we, will, filler and long sentences', () => {
      const codes = lint({
        sections: [
          section(
            'Definition',
            `We will simply send a reminder. ${'Each reminder '.repeat(18)}ends.`
          ),
        ],
      })
        .filter((f) => f.ruleId === 'DW-14')
        .map((f) => f.message.match(/\(([\w-]+)\)/)?.[1])
      expect(codes).toEqual(['we', 'will', 'filler', 'sentence-length'])
    })
  })
})

describe('lintUnitWarnings (readiness)', () => {
  it('flags stored pages with the same checks, except missing fields', () => {
    const findings = lintUnitWarnings({
      kind: 'concept',
      fields: {},
      sections: [
        {
          key: 'fields',
          title: 'Structured fields',
          bodyMarkdown: '```json\n{}\n```',
        },
        { key: 'section-1', title: 'Definition', bodyMarkdown: 'TBD' },
      ],
    })
    expect(findings.map((f) => f.ruleId)).toEqual(['DW-04'])
  })
})

it('exports the installed escalation line', () => {
  expect(DOCS_UNIT_ESCALATION_LINE).toBe(
    'This page failed the documentation checks twice. Fix what you can, keep the page as written, and ask your orchestrator to review it in your report.'
  )
})
