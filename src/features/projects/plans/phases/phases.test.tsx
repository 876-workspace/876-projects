/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { WorkContext } from '@876/projects/contracts'
import { PlanPhasesView } from './plan-phases-view'
import { loadPlanPhases, type PhasesClient } from './load-phases'

afterEach(cleanup)

const note = (kind: string, body = 'body') => ({
  id: `n_${kind}`,
  kind,
  bodyMarkdown: body,
  authorExecutionId: null,
  authorUserId: null,
  createdAt: 1,
})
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
  it('shows needs successor only when set', () => {
    render(
      <PlanPhasesView
        projectId="pr"
        context={ctx([phase(1, { needsSuccessor: true }), phase(2)])}
      />
    )
    expect(screen.getAllByText('Needs successor')).toHaveLength(1)
  })
  it('labels note kinds with text', () => {
    render(
      <PlanPhasesView
        projectId="pr"
        context={ctx([
          phase(1, { latestNote: note('checkpoint') }),
          phase(2, { latestNote: note('blocker') }),
          phase(3, { latestNote: note('progress') }),
        ])}
      />
    )
    expect(screen.getByText('Checkpoint')).toBeInTheDocument()
    expect(screen.getByText('Blocker')).toBeInTheDocument()
    expect(screen.getByText('Progress')).toBeInTheDocument()
  })
  it('renders the four badges, overlaps and issue links', () => {
    const s = (status: string, live = false) => ({
      executionId: `e_${status}`,
      title: `t ${status}`,
      harness: null,
      status,
      live,
    })
    render(
      <PlanPhasesView
        projectId="pr"
        context={ctx([
          phase(1, {
            issueIds: ['iss_1'],
            issues: [
              { id: 'iss_1', identifier: 'PROJ-7', title: 'Label groups' },
            ],
            overlaps: [
              {
                briefId: 'b',
                briefKey: 'k',
                title: 'Other',
                phaseNumber: 2,
                paths: ['a.ts'],
              },
            ],
            sessions: [
              s('running', true),
              s('completed'),
              s('failed'),
              s('handed_off'),
            ],
          }),
        ])}
      />
    )
    for (const l of ['Working', 'Completed', 'Stopped', 'Taken over'])
      expect(screen.getByText(l)).toBeInTheDocument()
    expect(screen.getByText('Overlap')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'PROJ-7' })).toHaveAttribute(
      'href',
      '/issues/PROJ-7'
    )
    expect(screen.getByText('Label groups')).toBeInTheDocument()
  })
  it('lists accepted decisions first', () => {
    const d = (id: string, binding: boolean) => ({
      id,
      title: id,
      kind: 'k',
      status: 's',
      scope: 'plan' as const,
      binding,
      decisionMarkdown: '',
      rationaleMarkdown: '',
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
  it('shows the empty state', () => {
    render(<PlanPhasesView projectId="pr" context={ctx([])} />)
    expect(
      screen.getByText(/Phases appear when an orchestrator defines them/)
    ).toBeInTheDocument()
  })
})

describe('loadPlanPhases', () => {
  const client = (get: ReturnType<typeof vi.fn>) =>
    ({ delivery: { workContext: { get } } }) as unknown as PhasesClient
  it('returns the context', async () => {
    const get = vi.fn().mockResolvedValue({ data: ctx([]) })
    const r = await loadPlanPhases(client(get), 'org', 'pl')
    expect(r.ok).toBe(true)
    expect(get).toHaveBeenCalledWith('org', { planId: 'pl' })
  })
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
