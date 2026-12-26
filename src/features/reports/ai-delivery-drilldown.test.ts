import { describe, expect, it } from 'vitest'

import { buildAiDeliveryHref, buildDrillBreadcrumbs, drillDownRowState, formatUsageDuration, resolveInitialBreakdown, splitModelEffort, switchBreakdownState } from './ai-delivery-drilldown.js'

const PERIOD = { from: 100, to: 200, projectId: 'prj_1' }

describe('ai-delivery-drilldown', () => {

  it('drills from developer to family, family with children to child family, leaf family to model, and model to effort', () => {
    const fromDev = drillDownRowState({ breakdown: 'developer' }, 'anthropic')
    expect(fromDev).toEqual({ breakdown: 'family', developer: 'anthropic' })

    const fromParentFamily = drillDownRowState(fromDev!, 'claude', {
      familyHasChildren: true,
    })
    expect(fromParentFamily).toEqual({
      breakdown: 'family',
      developer: 'anthropic',
      family: 'claude',
    })

    const fromLeafFamily = drillDownRowState(fromParentFamily!, 'claude-sonnet', {
      familyHasChildren: false,
    })
    expect(fromLeafFamily).toEqual({
      breakdown: 'model',
      developer: 'anthropic',
      family: 'claude-sonnet',
    })

    const fromModel = drillDownRowState(fromLeafFamily!, 'claude-sonnet-5-5')
    expect(fromModel).toEqual({
      breakdown: 'effort',
      developer: 'anthropic',
      family: 'claude-sonnet',
      model: 'claude-sonnet-5-5',
    })

    expect(drillDownRowState(fromModel!, 'high')).toBeNull()
    expect(drillDownRowState({ breakdown: 'developer' }, 'unknown')).toBeNull()
  })

  it('auto-advances family breakdown to model when the selected family has no children', () => {
    expect(
      resolveInitialBreakdown(
        'family',
        { developer: 'anthropic', family: 'claude-sonnet' },
        false
      )
    ).toBe('model')
    expect(
      resolveInitialBreakdown(
        'family',
        { developer: 'anthropic', family: 'claude' },
        true
      )
    ).toBe('family')
    expect(resolveInitialBreakdown(undefined, { model: 'm1' })).toBe('effort')
  })

  it('clears deeper incompatible filters when switching breakdowns', () => {
    const deep = {
      breakdown: 'effort' as const,
      developer: 'anthropic',
      family: 'claude-sonnet',
      model: 'claude-sonnet-5-5',
    }
    expect(switchBreakdownState(deep, 'developer')).toEqual({
      breakdown: 'developer',
    })
    expect(switchBreakdownState(deep, 'family')).toEqual({
      breakdown: 'family',
      developer: 'anthropic',
    })
    expect(switchBreakdownState(deep, 'model')).toEqual({
      breakdown: 'model',
      developer: 'anthropic',
      family: 'claude-sonnet',
    })
    expect(switchBreakdownState(deep, 'harness')).toEqual({
      breakdown: 'harness',
      developer: 'anthropic',
      family: 'claude-sonnet',
      model: 'claude-sonnet-5-5',
    })
  })

  it('builds breadcrumbs that reset to each drill level', () => {
    const crumbs = buildDrillBreadcrumbs(
      PERIOD,
      {
        breakdown: 'effort',
        developer: 'anthropic',
        family: 'claude-sonnet',
        model: 'claude-sonnet-5-5',
      },
      {
        developerName: 'Anthropic',
        familyPath: [
          { key: 'claude', name: 'Claude', hasChildren: true },
          { key: 'claude-sonnet', name: 'Claude Sonnet', hasChildren: false },
        ],
        modelName: 'Claude Sonnet 5.5',
      }
    )

    expect(crumbs.map((c) => c.label)).toEqual([
      'All developers',
      'Anthropic',
      'Claude',
      'Claude Sonnet',
      'Claude Sonnet 5.5',
    ])
    expect(crumbs[0]!.href).toBe(
      '/reports/ai-delivery?from=100&to=200&projectId=prj_1'
    )
    expect(crumbs[1]!.href).toBe(
      '/reports/ai-delivery?from=100&to=200&projectId=prj_1&breakdown=family&developer=anthropic'
    )
    expect(crumbs[2]!.href).toBe(
      '/reports/ai-delivery?from=100&to=200&projectId=prj_1&breakdown=family&developer=anthropic&family=claude'
    )
    expect(crumbs[3]!.href).toBe(
      '/reports/ai-delivery?from=100&to=200&projectId=prj_1&breakdown=model&developer=anthropic&family=claude-sonnet'
    )
    expect(crumbs[4]!.href).toBeNull()
  })

  it('splits model-effort keys and formats durations', () => {
    expect(
      splitModelEffort('claude-sonnet-5-5 · high', 'Claude Sonnet 5.5 · high')
    ).toEqual({
      modelKey: 'claude-sonnet-5-5',
      modelLabel: 'Claude Sonnet 5.5',
      effort: 'high',
    })
    expect(formatUsageDuration(null)).toBe('—')
    expect(formatUsageDuration(850)).toBe('850 ms')
    expect(formatUsageDuration(12_340)).toBe('12.3s')
    expect(formatUsageDuration(125_000)).toBe('2m 5s')
    expect(
      buildAiDeliveryHref(PERIOD, { breakdown: 'model-effort', developer: 'openai' })
    ).toBe(
      '/reports/ai-delivery?from=100&to=200&projectId=prj_1&breakdown=model-effort&developer=openai'
    )
  })
})
