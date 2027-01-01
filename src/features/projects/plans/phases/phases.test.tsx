/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { WorkContext } from '@876/projects/contracts'
import { PlanPhasesView } from './plan-phases-view'
import { loadPlanPhases, type PhasesClient } from './load-phases'

afterEach(cleanup)
const phase = (
  number: number,
  extra: Partial<WorkContext['phases'][number]> = {}
): WorkContext['phases'][number] => ({
  id: `ph_${number}`,
  number,
  name: `Phase ${number}`,
  title: `Title ${number}`,
  status: 'active',
  objectiveMarkdown: '',
  issueIds: [],
  issues: [],
  currentBrief: null,
  latestNote: null,
  needsSuccessor: false,
  overlaps: [],
  sessions: [],
  decisions: [],
  ...extra,
})
const ctx = (phases: WorkContext['phases'], extra: Partial<WorkContext> = {}) =>
  ({
    object: 'projects.work-context',
    plan: { id: 'p', projectId: 'pr', title: 'P', summary: null },
    focusPhaseId: null,
    phases,
    decisions: [],
    reviewObligations: [],
    coordinator: { current: null, recentChanges: [] },
    verifyNotice: '',
    markdown: '',
    ...extra,
  }) as WorkContext

describe('PlanPhasesView', () => {
  it('orders phases by number', () => {
    render(
      <PlanPhasesView projectId="pr" context={ctx([phase(2), phase(1)])} />
    )
    const items = within(
      screen.getByRole('list', { name: 'Phases' })
    ).getAllByText(/^Phase \d$/)
    expect(items.map((i) => i.textContent)).toEqual(['Phase 1', 'Phase 2'])
  })
  it('shows an open question of a phase as one, not as proposed', () => {
    const d = (id: string, open: boolean) => ({
      id,
      number: null,
      displayId: null,
      title: id,
      status: 'proposed',
      open,
    })
    render(
      <PlanPhasesView
        projectId="pr"
        context={ctx([
          phase(1, { decisions: [d('question', true), d('choice', false)] }),
        ])}
      />
    )
    const rows = within(
      screen.getByRole('list', { name: 'Phase decisions' })
    ).getAllByRole('listitem')
    expect(rows.map((row) => row.textContent)).toEqual([
      'questionOpen question',
      'choiceProposed',
    ])
  })
  it('lists accepted decisions first', () => {
    const d = (id: string, binding: boolean) => ({
      id,
      title: id,
      kind: 'k',
      status: 's',
      scope: 'plan' as const,
      binding,
      bodyMarkdown: '',
    })
    render(
      <PlanPhasesView
        projectId="pr"
        context={ctx([], {
          decisions: [d('proposed', false), d('accepted', true)],
        })}
      />
    )
    const items = screen.getAllByText(/^(proposed|accepted)$/)
    expect(items.map((i) => i.textContent)).toEqual(['accepted', 'proposed'])
  })
})

describe('loadPlanPhases', () => {
  const client = (get: ReturnType<typeof vi.fn>) =>
    ({ delivery: { workContext: { get } } }) as unknown as PhasesClient
  it('maps API errors and throws', async () => {
    const e = await loadPlanPhases(
      client(vi.fn().mockResolvedValue({ error: { message: 'nope' } })),
      'o',
      'p'
    )
    expect(e).toEqual({ ok: false, message: 'nope' })
    const t = await loadPlanPhases(
      client(vi.fn().mockRejectedValue(new Error('boom'))),
      'o',
      'p'
    )
    expect(t).toEqual({ ok: false, message: 'boom' })
  })
})
