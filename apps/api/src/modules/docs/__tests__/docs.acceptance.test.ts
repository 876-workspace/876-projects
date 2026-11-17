import { describe, expect, it } from 'vitest'
import { DOCS_TEMPLATES } from '@876/projects/contracts'
import { lintDocsUnit } from '../docs.content-contracts.js'

/**
 * Plan stripe-style-documentation §8 (Phase 10): "the `docs.write` workflow with a bad
 * title, a path in `purpose`, a secret: refused with DW-06e, DW-08, DW-02 and
 * fix hints". The unit is fixture F1 (the fleet endpoint page) as an agent
 * would write it today, with a live key added to its example.
 */
const fleet = {
  unitKey: 'endpoint:./api/delivery/fleet',
  kind: 'endpoint',
  title: 'GET /api/delivery/fleet',
  summary: 'Returns the machines, protected rules and quota of the fleet.',
  fields: {
    method: 'GET',
    path: '/api/delivery/fleet',
    purpose:
      'Enforces access through requireApiAccess in src/lib/auth/api-permission.ts.',
  },
  sections: [
    {
      heading: 'Examples',
      markdown:
        "```bash\ncurl -H 'Authorization: Bearer sk_live_51HabcdefGhijkl' '/api/delivery/fleet'\n```",
    },
  ],
}

describe('acceptance: the docs.write workflow refuses a bad title, a path in purpose and a secret', () => {
  const findings = lintDocsUnit(fleet, DOCS_TEMPLATES.endpoint, 'standard')

  for (const ruleId of ['DW-06e', 'DW-08', 'DW-02'] as const) {
    it(`refuses with ${ruleId} and a fix hint`, () => {
      const finding = findings.find((f) => f.ruleId === ruleId)
      expect(
        finding,
        `${ruleId} missing from ${JSON.stringify(findings)}`
      ).toBeDefined()
      expect(finding!.severity).toBe('error')
      expect(finding!.fixHint.trim().length).toBeGreaterThan(10)
      expect(finding!.message.trim().length).toBeGreaterThan(10)
    })
  }

  it('puts DW-06e on the title, DW-08 on purpose and DW-02 on the example', () => {
    const at = (ruleId: string) =>
      findings.filter((f) => f.ruleId === ruleId).map((f) => f.section)
    expect(at('DW-06e')).toContain('title')
    expect(at('DW-08')).toContain('purpose')
    expect(at('DW-02')).toContain('Examples')
  })
})
