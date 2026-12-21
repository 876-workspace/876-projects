import { beforeEach, describe, expect, it, vi } from 'vitest'

const { repository } = vi.hoisted(() => ({
  repository: {
    listActiveClaudeModelKeys: vi.fn(),
    listHarnessModelBindings: vi.fn(),
    upsertHarnessModelBinding: vi.fn(),
  },
}))
vi.mock('../ai-catalog.repository.js', () => repository)

import {
  bindNewClaudeModels,
  planClaudeBindings,
  type BoundHarnessModel,
} from '../ai-catalog.claude-bindings.js'

const effort = (options: string[], defaultValue?: string) => [
  {
    semanticKey: 'reasoning.effort',
    rawKey: 'effort',
    label: 'Effort',
    type: 'select',
    options,
    ...(defaultValue ? { defaultValue } : {}),
  },
]
const FIVE = ['low', 'medium', 'high', 'xhigh', 'max']

const claudeCode = (modelKey: string, options = FIVE): BoundHarnessModel => ({
  harnessKey: 'claude-code',
  modelKey,
  rawModelIdentifier: modelKey,
  optionDescriptors: effort(options, 'medium'),
})
const agy = (modelKey: string, level: string): BoundHarnessModel => ({
  harnessKey: 'antigravity',
  modelKey,
  rawModelIdentifier: `${modelKey}-${level}`,
  optionDescriptors: [],
})

const BOUND = [
  claudeCode('claude-sonnet-5-5'),
  claudeCode('claude-opus-5-5'),
  claudeCode('claude-haiku-5-5'),
  claudeCode('claude-fable-5-2'),
  claudeCode('claude-sonnet-4-6', ['low', 'medium', 'high', 'max']),
  ...['low', 'medium', 'high'].flatMap((level) => [
    agy('claude-sonnet-5-5', level),
    agy('claude-opus-5-5', level),
  ]),
]

describe('planClaudeBindings', () => {
  it('binds a new Sonnet and Opus to Claude Code and Antigravity with the family efforts', () => {
    const planned = planClaudeBindings({
      modelKeys: [
        'claude-sonnet-5-5',
        'claude-sonnet-5-6',
        'claude-opus-5-6',
        'claude-haiku-5-5',
        'claude-fable-5-2',
      ],
      bindings: BOUND,
    })
    expect(
      planned
        .filter((binding) => binding.harnessKey === 'claude-code')
        .map((binding) => binding.rawModelIdentifier)
        .sort()
    ).toEqual(['claude-opus-5-6', 'claude-sonnet-5-6'])
    expect(planned[0]!.optionDescriptors).toEqual(effort(FIVE, 'medium'))
    expect(
      planned
        .filter((binding) => binding.harnessKey === 'antigravity')
        .map((binding) => [binding.rawModelIdentifier, binding.impliedOptions])
        .sort()
    ).toEqual([
      ['claude-opus-5-6-high', { effort: 'high' }],
      ['claude-opus-5-6-low', { effort: 'low' }],
      ['claude-opus-5-6-medium', { effort: 'medium' }],
      ['claude-sonnet-5-6-high', { effort: 'high' }],
      ['claude-sonnet-5-6-low', { effort: 'low' }],
      ['claude-sonnet-5-6-medium', { effort: 'medium' }],
    ])
  })

  it('compares versions numerically and binds every release newer than the bound one', () => {
    const planned = planClaudeBindings({
      modelKeys: ['claude-sonnet-5-9', 'claude-sonnet-5-10'],
      bindings: [claudeCode('claude-sonnet-5-9')],
    })
    expect(planned.map((binding) => binding.rawModelIdentifier)).toEqual([
      'claude-sonnet-5-10',
    ])
  })

  it('leaves older, dated and already bound models unbound', () => {
    expect(
      planClaudeBindings({
        modelKeys: [
          'claude-sonnet-4-5',
          'claude-sonnet-4-20250514',
          'claude-opus-4-1-20250805',
          'claude-sonnet-5-5',
          'claude-opus-5-5',
        ],
        bindings: BOUND,
      })
    ).toEqual([])
  })

  it('does not add Antigravity bindings for a family it does not offer', () => {
    const planned = planClaudeBindings({
      modelKeys: ['claude-haiku-5-6'],
      bindings: BOUND,
    })
    expect(planned.map((binding) => binding.harnessKey)).toEqual([
      'claude-code',
    ])
  })

  it('starts a family with nothing bound at its newest model and the standard efforts', () => {
    const planned = planClaudeBindings({
      modelKeys: ['claude-fable-5-2', 'claude-fable-5-1', 'claude-fable-5'],
      bindings: [],
    })
    expect(planned).toEqual([
      {
        harnessKey: 'claude-code',
        modelKey: 'claude-fable-5-2',
        rawModelIdentifier: 'claude-fable-5-2',
        optionDescriptors: effort(FIVE, 'medium'),
      },
    ])
  })
})

describe('bindNewClaudeModels', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    repository.listActiveClaudeModelKeys.mockResolvedValue([
      'claude-sonnet-5-5',
      'claude-sonnet-5-6',
      'claude-opus-5-6',
    ])
    repository.listHarnessModelBindings.mockResolvedValue(BOUND)
    repository.upsertHarnessModelBinding.mockResolvedValue({})
  })

  it('writes each planned binding as an active native binding and reports it', async () => {
    const summary = await bindNewClaudeModels()
    expect(summary.created).toHaveLength(8)
    expect(repository.upsertHarnessModelBinding).toHaveBeenCalledWith(
      expect.objectContaining({
        harnessKey: 'claude-code',
        modelKey: 'claude-sonnet-5-6',
        routeKey: 'native',
        rawModelIdentifier: 'claude-sonnet-5-6',
        status: 'active',
        sourceKey: 'anthropic',
      })
    )
    expect(repository.upsertHarnessModelBinding).toHaveBeenCalledWith(
      expect.objectContaining({
        harnessKey: 'antigravity',
        rawModelIdentifier: 'claude-opus-5-6-high',
        impliedOptions: { effort: 'high' },
      })
    )
  })

  it('writes nothing once the new models are bound', async () => {
    repository.listHarnessModelBindings.mockResolvedValue([
      ...BOUND,
      claudeCode('claude-sonnet-5-6'),
      claudeCode('claude-opus-5-6'),
      ...['low', 'medium', 'high'].flatMap((level) => [
        agy('claude-sonnet-5-6', level),
        agy('claude-opus-5-6', level),
      ]),
    ])
    expect(await bindNewClaudeModels()).toEqual({ created: [] })
    expect(repository.upsertHarnessModelBinding).not.toHaveBeenCalled()
  })
})
