import { describe, expect, it } from 'vitest'

import { buildAiUsageQuery } from '../reports.ai-repository.js'

const QUERY = { from: 1788400000, to: 1788500000, projectId: undefined } as {
  from: number
  to: number
  projectId?: string
}

describe('AI usage dimensions', () => {
  it.each([
    ['model', 'e.model_key', 'projects_ai_models'],
    ['canonical-model', 'e.canonical_model_key', 'projects_ai_models'],
    ['reported-model', 'COALESCE(e.raw_model_identifier, e.model_key)', 'projects_ai_models'],
    ['model-family', 'e.model_family', 'projects_ai_model_families'],
    ['model-family-root', 'family_roots', 'projects_ai_model_families'],
    ['model-developer', 'e.model_developer_org_key', 'projects_ai_organizations'],
    ['model-provider', 'e.model_provider_key', 'projects_ai_providers'],
    ['gateway-provider', 'e.gateway_provider_key', 'projects_ai_providers'],
    ['harness-organization', 'e.harness_org_key', 'projects_ai_organizations'],
    ['harness', 'e.harness_key', 'projects_ai_harnesses'],
    ['controller', 'e.controller_harness_key', 'projects_ai_harnesses'],
    ['route', 'e.route_key', 'projects_ai_routes'],
    ['reasoning', 'COALESCE(e.reasoning_canonical, lp.requested_effort)', 'projects_execution_launch_provenance'],
    ['model-effort', 'COALESCE(e.reasoning_canonical, lp.requested_effort)', 'projects_ai_models'],
  ] as const)(
    'builds a %s aggregate over %s with catalog/provenance join %s',
    (dimension, expectedExpr, expectedTable) => {
      const built = buildAiUsageQuery('tnt_1', QUERY, dimension)
      expect(built.sql).toContain(expectedExpr)
      expect(built.sql).toContain(expectedTable)
      expect(built.sql).toContain("THEN 'Unknown'")
    }
  )

  it('tracks requested effort fallback only for reasoning and model-effort', () => {
    const reasoning = buildAiUsageQuery('tnt_1', QUERY, 'reasoning')
    expect(reasoning.sql).toContain('e.reasoning_canonical IS NOT NULL')
    expect(reasoning.sql).toContain('lp.requested_effort IS NOT NULL')
    expect(reasoning.sql).toContain('AS requested')

    const modelEffort = buildAiUsageQuery('tnt_1', QUERY, 'model-effort')
    expect(modelEffort.sql).toContain('e.reasoning_canonical IS NOT NULL')
    expect(modelEffort.sql).toContain("|| ' · ' ||")

    const model = buildAiUsageQuery('tnt_1', QUERY, 'model')
    expect(model.sql).toContain('false AS requested')
  })

  it('rejects removed duplicate dimensions and unknown dimensions', () => {
    expect(() =>
      buildAiUsageQuery('tnt_1', QUERY, 'developer' as never)
    ).toThrow('Unsupported AI usage dimension')
    expect(() =>
      buildAiUsageQuery('tnt_1', QUERY, 'provider' as never)
    ).toThrow('Unsupported AI usage dimension')
    expect(() =>
      buildAiUsageQuery('tnt_1', QUERY, 'nonsense' as never)
    ).toThrow('Unsupported AI usage dimension')
  })
})
