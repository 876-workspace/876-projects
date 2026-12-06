/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { AiPlan } from '@876/projects/contracts'

import { AiPlanRow, formatPlanFamilies } from './ai-plan-row'

function makePlan(overrides: Partial<AiPlan> = {}): AiPlan {
  return {
    id: 'aiplan_1',
    tenantId: null,
    shared: true,
    providerKey: 'anthropic',
    modelDeveloperKey: 'anthropic',
    key: 'claude-pro',
    name: 'Claude Pro',
    aliases: ['Pro'],
    families: [
      { familyKey: 'claude-opus', familyName: 'Claude Opus', notes: null },
      { familyKey: 'claude-sonnet', familyName: 'Claude Sonnet', notes: null },
      { familyKey: 'claude-haiku', familyName: null, notes: null },
    ],
    kind: 'consumer',
    status: 'active',
    prices: [],
    buckets: [],
    trainsOnInputsByDefault: null,
    optOutAvailable: null,
    zeroRetentionAvailable: null,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl: 'https://claude.com/pricing',
    checkedAt: 1796515200,
    notes: null,
    createdAt: 1796515200,
    updatedAt: 1796515200,
    ...overrides,
  }
}

describe('AiPlanRow', () => {
  it('shows the Shared badge, lists included families, and hides edit and retire actions for shared plans', () => {
    const onEdit = vi.fn()
    const onRetire = vi.fn()
    render(<AiPlanRow plan={makePlan()} onEdit={onEdit} onRetire={onRetire} />)

    expect(screen.getByText('Claude Pro')).toBeInTheDocument()
    expect(screen.getByText('Shared')).toBeInTheDocument()
    expect(
      screen.getByText('Claude Opus, Claude Sonnet, claude-haiku')
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Retire' })
    ).not.toBeInTheDocument()
  })

  it('omits the Shared badge and renders edit and retire actions for private tenant plans', () => {
    const onEdit = vi.fn()
    const onRetire = vi.fn()
    const plan = makePlan({
      id: 'aiplan_private',
      tenantId: 'tnt_1',
      shared: false,
      name: 'Enterprise Claude',
      families: [
        { familyKey: 'claude-opus', familyName: 'Claude Opus', notes: null },
      ],
    })
    render(<AiPlanRow plan={plan} onEdit={onEdit} onRetire={onRetire} />)

    expect(screen.getByText('Enterprise Claude')).toBeInTheDocument()
    expect(screen.queryByText('Shared')).not.toBeInTheDocument()
    expect(screen.getByText('Claude Opus')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    expect(onEdit).toHaveBeenCalledWith(plan)

    fireEvent.click(screen.getByRole('button', { name: 'Retire' }))
    expect(onRetire).toHaveBeenCalledWith(plan)
  })

  it('formats family names with fallback to familyKey', () => {
    expect(formatPlanFamilies(makePlan())).toBe(
      'Claude Opus, Claude Sonnet, claude-haiku'
    )
  })
})
