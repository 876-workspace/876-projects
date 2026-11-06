import { createVisualPlanFixture } from '@876/projects/richdoc'
import { flushSync } from 'react-dom'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { commands, page, userEvent } from 'vitest/browser'

import '../src/app/globals.css'
import { PlanSectionNav } from '../src/features/collaboration/components/plan-section-nav.js'
import { RichDocView } from '../src/features/collaboration/components/richdoc-view.js'
import { isUpgradeable } from '../src/features/exhibits/registry.js'

vi.mock('@/lib/client/references', () => ({
  createReferenceResolver: () => async (type: string, id: string) => {
    if (type === 'issue') {
      return {
        title: `PROJ-${id.slice(-4)} · Implemented item`,
        identifier: `PROJ-${id.slice(-4)}`,
        status: 'in-progress',
        url: `/issues/${id}`,
        assignee: 'Ada',
      }
    }
    return null
  },
}))
vi.mock('@/lib/client/code', () => ({
  codeClient: {
    projectPullRequest: vi.fn(
      async (_projectId: string, pullRequestId: string) => ({
        data: {
          id: pullRequestId,
          number: 104,
          title: 'Background export queue and worker pipeline',
          state: 'open',
          url: 'https://github.com/example/repo/pull/104',
          repositoryName: 'projects',
          headBranch: 'feat/export-queue',
          baseBranch: 'main',
          authorLogin: 'ada',
          reviewState: 'APPROVED',
          checksState: 'PASSING',
          checks: { total: 4, pending: 0, failed: 0, state: 'PASSING' },
          reviewers: [{ login: 'grace', state: 'APPROVED', bot: false }],
          previews: [],
          createdAt: '2026-11-01T12:00:00Z',
          updatedAt: '2026-11-01T12:00:00Z',
        },
        error: null,
      })
    ),
  },
}))
vi.mock('@/lib/client/delivery', () => ({
  deliveryClient: {
    retrieveRun: vi.fn(async (runId: string) => ({
      data: {
        id: runId,
        number: 42,
        title: 'Worker pipeline verification',
        status: 'implementing',
        branch: 'feat/export-queue',
        tasksTotal: 3,
        tasksCompleted: 1,
        startedAt: '2026-11-01T12:00:00Z',
      },
      error: null,
    })),
    listTasks: vi.fn(async () => ({
      data: [
        { id: 'task_1', title: 'Export queue and schema', status: 'completed' },
        { id: 'task_2', title: 'Worker retry logic', status: 'in-progress' },
        { id: 'task_3', title: 'E2E smoke test', status: 'pending' },
      ],
      error: null,
    })),
    listExecutions: vi.fn(async () => ({
      data: [
        {
          id: 'exec_1',
          status: 'running',
          agent: 'agent-42',
          summary: 'Running worker retry tests',
        },
      ],
      error: null,
    })),
  },
}))
vi.mock('@/lib/client/plan-artifacts', () => ({
  artifactContentUrl: () => '',
  planArtifactsClient: { resolve: vi.fn() },
}))

const OUT = '/tmp/visual-plans-shots'
const doc = createVisualPlanFixture()
const upgraded = doc.blocks.filter((block) => isUpgradeable(block.type)).length

/** Mirrors the plan page composition: article column plus context aside. */
function PlanPage() {
  return (
    <div className="bg-canvas text-fg min-h-screen p-4 sm:p-7">
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_260px]">
        <article className="mx-auto w-full max-w-3xl py-2">
          <p className="text-fg-muted text-tiny mb-2 tracking-wide uppercase">
            Implementation plan
          </p>
          <h1 className="projects-page-title mb-3">Queue report exports</h1>
          <p className="text-fg-muted text-small mb-6">Updated 1 Nov 2026</p>
          <PlanSectionNav doc={doc} placement="inline" />
          <RichDocView
            value={doc}
            headingOffset={1}
            headingAnchors
            planContext={{
              planId: 'plan_fixture',
              title: 'Queue report exports',
              revision: 1,
            }}
          />
        </article>
        <aside
          className="border-line text-small flex flex-col gap-6 border-t pt-6 lg:sticky lg:top-6 lg:border-t-0 lg:border-l lg:pl-6"
          aria-label="Plan context"
        >
          <PlanSectionNav doc={doc} placement="aside" />
          <div>
            <h2 className="text-fg mb-2 font-medium">Plan context</h2>
            <p className="text-fg-muted">Implementation plan · active</p>
          </div>
        </aside>
      </div>
    </div>
  )
}

it('keeps an invalid exhibit projection visible alongside the rest of the plan', async () => {
  const invalid = {
    schema: '876.richdoc' as const,
    version: 1 as const,
    blocks: [
      {
        id: 'blk_invalid',
        type: 'exhibit' as const,
        data: {
          exhibit: 'chart.pie',
          version: 1,
          data: { segments: [] },
          projection: {
            title: 'Unavailable chart',
            text: 'Saved projection remains visible',
          },
        },
      },
      ...doc.blocks,
    ],
  }
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  flushSync(() => root!.render(<RichDocView value={invalid} />))
  await expect
    .poll(() => document.body.textContent)
    .toContain('Saved projection remains visible')
  expect(
    document.querySelector('#rd-blk_invalid')?.getAttribute('data-upgraded')
  ).toBeNull()
  expect(document.body.textContent).toContain('Queued export lifecycle')
})

it('renders exhibits and opens chart data by keyboard', async () => {
  await mountPlan(1280, 'light')
  for (const id of [
    'chart.bar',
    'chart.pie',
    'diagram.flow',
    'code.file-tree',
    'chart.line',
    'metric.row',
    'diagram.states',
    'code.diff',
    'work.issues',
    'work.dependencies',
    'pr.status',
    'run.progress',
    'model.scenarios',
    'explainer.steps',
    'decision.tradeoffs',
    'diagram.sequence',
    'data.schema',
  ]) {
    expect(
      document
        .querySelector(`[data-exhibit="${id}"]`)
        ?.getAttribute('data-upgraded')
    ).toBe('true')
  }
  const button = document.querySelector<HTMLButtonElement>('.exhibit-toggle')!
  button.focus()
  await userEvent.keyboard('{Enter}')
  expect(button.getAttribute('aria-expanded')).toBe('true')
  expect(button.parentElement?.querySelector('table')).not.toBeNull()
  const scenario = document.querySelector(
    '[data-exhibit="model.scenarios"]'
  )!.nextElementSibling!
  await expect.poll(() => scenario.querySelector('select')).not.toBeNull()
  const select = scenario.querySelector('select')!
  select.focus()
  await userEvent.selectOptions(select, 'large')
  expect(scenario.textContent).toContain('Long')
  const steps = document.querySelector(
    '[data-exhibit="explainer.steps"]'
  )!.nextElementSibling!
  await expect.poll(() => steps.querySelector('button')).not.toBeNull()
  const next = Array.from(steps.querySelectorAll('button')).find(
    (b) => b.textContent === 'Next'
  )!
  next.focus()
  await userEvent.keyboard('{Enter}')
  expect(steps.textContent).toContain('Step 2 of 2')
})

it('navigates to work records by keyboard links', async () => {
  await mountPlan(1280, 'light')
  const issueLink = document.querySelector<HTMLAnchorElement>(
    'a[href="/issues/iss_exports_1"]'
  )!
  expect(issueLink).not.toBeNull()
  issueLink.focus()
  expect(document.activeElement).toBe(issueLink)

  const prLink = document.querySelector<HTMLAnchorElement>(
    'a[href="https://github.com/example/repo/pull/104"]'
  )!
  expect(prLink).not.toBeNull()
  prLink.focus()
  expect(document.activeElement).toBe(prLink)

  const runLink = document.querySelector<HTMLAnchorElement>(
    'a[href="/delivery/runs/run_exports_pipeline"]'
  )!
  expect(runLink).not.toBeNull()
  runLink.focus()
  expect(document.activeElement).toBe(runLink)
})

it('selects a decision option with the keyboard', async () => {
  await mountPlan(1280, 'light')
  const option = document.querySelector<HTMLInputElement>(
    'input[data-decision-option-label="Keep 60 seconds"]'
  )!
  option.focus()
  await userEvent.keyboard(' ')
  expect(option.checked).toBe(true)
  expect(document.body.textContent).toContain('Copy as prompt')
})

it('selects a state with the keyboard and highlights its outgoing transition', async () => {
  await mountPlan(1280, 'light')
  const stateHost = document.querySelector(
    '[data-exhibit="diagram.states"]'
  )!.nextElementSibling!
  const queued = stateHost.querySelector<SVGElement>(
    '[role="button"][aria-label^="Queued"]'
  )!
  queued.focus()
  await userEvent.keyboard('{Enter}')
  expect(queued.getAttribute('aria-pressed')).toBe('true')
  expect(stateHost.querySelector('.fl-edge')?.getAttribute('data-dim')).toBe(
    'false'
  )
})

let root: Root | undefined
afterEach(async () => {
  root?.unmount()
  root = undefined
  document.body.replaceChildren()
  document.documentElement.classList.remove('dark', 'light')
  await commands.emulateMedia('screen')
})

async function mountPlan(width: number, theme: 'light' | 'dark') {
  await page.viewport(width, 900)
  document.documentElement.classList.add(theme)
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  flushSync(() => root!.render(<PlanPage />))
  await expect
    .poll(() => document.querySelectorAll('[data-upgraded="true"]').length, {
      timeout: 15000,
    })
    .toBe(upgraded)
  await new Promise((resolve) => setTimeout(resolve, 400))
}

/** Grow the viewport to the document so screenshots show the whole plan. */
async function fitViewport(width: number) {
  await page.viewport(
    width,
    Math.min(document.documentElement.scrollHeight, 12000)
  )
  await new Promise((resolve) => setTimeout(resolve, 400))
}

for (const [label, width] of [
  ['desktop', 1280],
  ['mobile', 390],
] as const) {
  for (const theme of ['light', 'dark'] as const) {
    it(`renders the visual plan (${label}, ${theme})`, async () => {
      await mountPlan(width, theme)
      // Wide content scrolls inside its own container, never the page.
      await fitViewport(width)
      const clipped = (el: Element) => {
        for (let p = el.parentElement; p; p = p.parentElement) {
          const o = getComputedStyle(p).overflowX
          if (o === 'auto' || o === 'scroll' || o === 'hidden') return true
        }
        return false
      }
      const offenders = [...document.querySelectorAll('body *')]
        .filter(
          (el) => el.getBoundingClientRect().right > width + 1 && !clipped(el)
        )
        .slice(0, 5)
        .map((el) => `${el.tagName}.${String(el.getAttribute('class'))}`)
      const t = document.querySelector('.rd-table-scroll')!
      const chain: string[] = []
      for (let e: Element | null = t; e; e = e.parentElement)
        chain.push(
          `${e.tagName}.${String(e.getAttribute('class')).slice(0, 30)} ${Math.round(e.getBoundingClientRect().width)}`
        )
      expect(offenders, chain.join('\n')).toEqual([])
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width)
      expect(document.body.scrollWidth).toBeLessThanOrEqual(width)
      const violations = await commands.auditDocument()
      expect(
        violations.filter(
          (v) => v.impact === 'serious' || v.impact === 'critical'
        ),
        JSON.stringify(violations, null, 2)
      ).toEqual([])
      await commands.shootDocument(`${OUT}/${label}-${theme}.png`)
    })
  }
}

it('prints the upgraded views (print media)', async () => {
  await mountPlan(794, 'light')
  await commands.emulateMedia('print')
  await fitViewport(794)
  expect(
    document.querySelectorAll('[data-upgraded="true"]:not([hidden])').length
  ).toBe(upgraded)
  const view = document.querySelector('.rd-upgrade .ex')!
  expect(getComputedStyle(view).display).not.toBe('none')
  expect(
    getComputedStyle(document.querySelector('[data-upgraded="true"]')!).display
  ).toBe('none')
  await commands.shootDocument(`${OUT}/print.png`)
})
