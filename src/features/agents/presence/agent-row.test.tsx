import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { AgentIdentity, AgentRow, shownHarness, shownType } from './agent-row'
import type { PresenceExecution } from './types'

afterEach(cleanup)

const NOW = 1_800_000_000

function makeExecution(
  overrides: Partial<PresenceExecution> = {}
): PresenceExecution {
  return {
    id: 'exec_1',
    parentId: null,
    depth: 0,
    startedAt: NOW - 120,
    finishedAt: null,
    lastActivityAt: NOW - 10,
    state: 'live',
    live: true,
    harnessName: 'Claude Code',
    harnessIconKey: 'harnesses/claude-code',
    modelName: 'Claude Sonnet 5.5',
    modelIconKey: 'providers/anthropic',
    title: 'Show harness logos on live cards',
    todos: [],
    taskCounts: { total: 0, completed: 0, inProgress: 0 },
    role: 'orchestrator',
    reasoning: 'High',
    currentTask: null,
    ...overrides,
  }
}

describe('AgentIdentity', () => {
  it('falls back to harness icon and name as the title when there is no model', () => {
    render(
      <AgentIdentity
        execution={makeExecution({
          modelName: null,
          modelIconKey: null,
          role: 'worker',
        })}
        now={NOW}
      />
    )
    const model = screen.getByTestId('agent-model')
    expect(model).toHaveTextContent('Claude Code')
    expect(
      within(model).getByRole('img', { name: 'Claude Code' })
    ).toHaveAttribute('title', 'Claude Code')
    expect(screen.queryByTestId('agent-meta')).toBeNull()
  })

  it('renders model icon and harness icon inline before the model name with no meta line when solo', () => {
    const execution = makeExecution({
      role: 'implementer',
      harnessName: 'OpenCode',
      harnessIconKey: 'harnesses/opencode',
      modelKey: 'claude-opus-5-5',
      modelName: 'Claude Opus 5.5',
      modelIconKey: 'providers/anthropic',
    })
    render(<AgentIdentity execution={execution} now={NOW} solo />)

    const model = screen.getByTestId('agent-model')
    expect(model).toHaveTextContent('Claude Opus 5.5')
    expect(screen.queryByTestId('agent-meta')).toBeNull()

    const imgs = model.querySelectorAll('img')
    expect(imgs).toHaveLength(2)
    expect(imgs[0]).toHaveAttribute('src', '/models/claude.svg')
    expect(imgs[1]).toHaveAttribute('src', '/harnesses/opencode.svg')

    const mark = within(model).getByRole('img', { name: 'OpenCode' })
    expect(mark).toHaveAttribute('title', 'OpenCode')
    expect(
      mark.compareDocumentPosition(screen.getByText('Claude Opus 5.5')) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
  })
})

describe('AgentRow', () => {
  it('shows the Gemini model logo, not the Google logo, and names the model beside it', () => {
    const execution = makeExecution({
      harnessName: 'Antigravity',
      harnessIconKey: 'harnesses/antigravity',
      modelKey: 'gemini-4-neon',
      modelName: 'Gemini 4 Neon',
      modelIconKey: 'providers/google',
      reasoning: 'High',
    })
    render(<AgentRow execution={execution} now={NOW} />)

    const meta = screen.getByTestId('worker-meta')
    expect(meta).toHaveTextContent(/Gemini 4 Neon · High$/)
    expect(document.querySelector('.agent-tile img')).toHaveAttribute(
      'src',
      '/models/gemini.svg'
    )
  })
})

it('says that a launch without a tool did not start', () => {
  expect(
    shownHarness({
      harnessName: 'Unknown harness',
      endReason: { reason: 'startup-failed', detail: null },
    })
  ).toBe('Not started')
})

describe('shownType', () => {
  it('shows the stored name of a built-in type where the role was shown', () => {
    expect(shownType({ role: 'documenter', typeName: 'Writer' })).toBe('Writer')
    expect(shownType({ role: 'reviewer', typeName: null })).toBe('Reviewer')
  })

  it('keeps a type every worker shares hidden, as its role was', () => {
    expect(
      shownType({ role: 'implementer', typeName: 'Implementer' })
    ).toBeNull()
    expect(shownType({ role: 'worker', typeName: null })).toBeNull()
  })

  it('shows a custom type by its own name, even on a shared base', () => {
    expect(
      shownType({ role: 'implementer', typeName: 'Migration author' })
    ).toBe('Migration author')
    expect(shownType({ role: 'reviewer', typeName: 'Security reviewer' })).toBe(
      'Security reviewer'
    )
  })

  it('names a role outside the table as before', () => {
    expect(shownType({ role: 'qa-lead' })).toBe('Qa lead')
  })
})

describe('shownHarness', () => {
  it.each([
    [{ harnessName: 'Codex' }, 'Codex'],
    [{ harnessName: 'Unknown harness', queued: true }, null],
    [{ harnessName: 'Unknown harness', launchFailed: true }, 'Not started'],
    [{ harnessName: 'Codex', launchFailed: true }, 'Codex'],
    [{ harnessName: 'Unknown harness' }, 'Unknown harness'],
  ])('names the tool of %j as %j', (execution, shown) => {
    expect(shownHarness(execution)).toBe(shown)
  })
})
