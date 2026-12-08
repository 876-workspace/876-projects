/** @vitest-environment jsdom */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { AgentIdentity, AgentRow, agentChipLabel } from './agent-row'
import { HarnessMark } from './harness-mark'
import { resolvePresenceIdentity } from './identity'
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

describe('HarnessMark', () => {
  it('renders a known harness logo at 14px with accessible label and tooltip', () => {
    render(
      <HarnessMark iconKey="harnesses/claude-code" name="Claude Code" />
    )
    const mark = screen.getByRole('img', { name: 'Claude Code' })
    expect(mark).toHaveAttribute('title', 'Claude Code')
    expect(mark).toHaveTextContent('')
    const img = mark.querySelector('img')
    expect(img).toHaveAttribute('src', '/harnesses/claude-code.svg')
    expect(img).toHaveAttribute('width', '14')
    expect(img).toHaveAttribute('height', '14')

    const svg = readFileSync(
      resolve(process.cwd(), 'src/ai/branding/assets/harnesses/claude-code.svg'),
      'utf8'
    )
    expect(svg).toContain('viewBox="0 0 24 24"')
    expect(svg).toContain('fill="#D97757"')
    expect(svg).toContain('<title>Claude Code</title>')
    expect(svg).toContain('fill-rule="evenodd"')
  })

  it('renders distinct logos for Claude Code, Codex, Antigravity, opencode, Pi, and Hermes', () => {
    const harnesses = [
      'claude-code',
      'codex',
      'antigravity',
      'opencode',
      'pi',
      'hermes',
    ]
    const srcs = new Set<string>()
    for (const raw of harnesses) {
      const id = resolvePresenceIdentity({ harness: raw })
      const { unmount } = render(
        <HarnessMark iconKey={id.harnessIconKey} name={id.harnessName} />
      )
      const mark = screen.getByRole('img', { name: id.harnessName })
      const src = mark.querySelector('img')?.getAttribute('src')
      expect(src, raw).toBeTruthy()
      srcs.add(src!)
      unmount()
    }
    expect(srcs.size).toBe(harnesses.length)
  })

  it('falls back to the generic terminal mark with the raw name for an unknown harness', () => {
    render(<HarnessMark iconKey={null} name="my-custom-harness" />)
    const mark = screen.getByRole('img', { name: 'my-custom-harness' })
    expect(mark).toHaveAttribute('title', 'my-custom-harness')
    expect(mark.querySelector('img')).toBeNull()
    expect(
      within(mark).getByTestId('harness-mark-fallback')
    ).toBeInTheDocument()
  })
})

describe('AgentIdentity', () => {
  it('places the model logo and harness logo inline before the model name, hides the Orchestrator badge, and keeps agentChipLabel complete', () => {
    const execution = makeExecution()
    render(<AgentIdentity execution={execution} now={NOW} />)

    const group = screen.getByTestId('agent-identity')
    expect(group).toHaveAttribute(
      'aria-label',
      agentChipLabel(execution, NOW)
    )
    const label = group.getAttribute('aria-label')
    expect(label).toContain('Claude Sonnet 5.5')
    expect(label).toContain('Claude Code')
    expect(label).toContain('Orchestrator')
    expect(label).toContain('Live')

    expect(group.querySelector('.agent-tile')).toBeNull()

    const model = screen.getByTestId('agent-model')
    expect(model).toHaveTextContent('Claude Sonnet 5.5')
    const imgs = model.querySelectorAll('img')
    expect(imgs).toHaveLength(2)
    expect(imgs[0]).toHaveAttribute('src', '/models/claude.svg')
    expect(imgs[1]).toHaveAttribute('src', '/harnesses/claude-code.svg')
    const mark = within(model).getByRole('img', { name: 'Claude Code' })
    expect(mark).toHaveAttribute('title', 'Claude Code')

    expect(screen.queryByTestId('agent-role')).toBeNull()
    expect(screen.queryByTestId('agent-meta')).toBeNull()
  })

  it('shows non-orchestrator distinguishing roles in meta on multi-agent cards and uses a muted dot when not live', () => {
    render(
      <AgentIdentity
        execution={makeExecution({ role: 'reviewer', live: false })}
        now={NOW}
      />
    )
    const model = screen.getByTestId('agent-model')
    expect(
      within(model).getByRole('img', { name: 'Claude Code' })
    ).toHaveAttribute('title', 'Claude Code')
    const meta = screen.getByTestId('agent-meta')
    expect(meta).not.toHaveTextContent('Claude Code')
    expect(within(meta).queryByTestId('agent-harness')).toBeNull()
    expect(within(meta).getByTestId('agent-role')).toHaveTextContent('Reviewer')
    expect(within(meta).queryByRole('img', { name: 'Claude Code' })).toBeNull()
    const liveDot = within(meta).getByTestId('agent-live-dot')
    expect(liveDot).toHaveAttribute('aria-hidden', 'true')
    expect(liveDot.querySelector('.live-delivery-ping')).toBeNull()
    expect(liveDot.querySelector('.bg-fg-muted')).not.toBeNull()
  })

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
  it('shows HarnessMark before model and effort with no harness text in worker-meta, while keeping harness in aria-label', () => {
    const execution = makeExecution({
      harnessName: 'Codex',
      harnessIconKey: 'harnesses/codex-cli',
      modelKey: 'gpt-6.2-sol',
      modelName: 'GPT 6.2 Sol',
      modelIconKey: 'providers/openai',
      reasoning: 'Medium',
    })
    render(<AgentRow execution={execution} now={NOW} />)

    const group = screen.getByTestId('agent-identity')
    expect(group.getAttribute('aria-label')).toContain('Codex')

    const meta = screen.getByTestId('worker-meta')
    expect(meta).toHaveTextContent(/^GPT 6\.2 Sol · Medium$/)
    expect(meta).not.toHaveTextContent('Codex')
    const modelSlot = meta.querySelector('[data-slot="model-name"]')
    expect(modelSlot?.querySelector('img')).toHaveAttribute(
      'src',
      '/providers/openai.svg'
    )
    const mark = within(meta).getByRole('img', { name: 'Codex' })
    expect(mark).toHaveAttribute('title', 'Codex')
    expect(mark.querySelector('img')).toHaveAttribute(
      'src',
      '/harnesses/codex-cli.svg'
    )
  })

  it('shows the Gemini model logo beside Gemini 4 Neon in worker-meta instead of Google logo', () => {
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
    expect(meta).toHaveTextContent(/^Gemini 4 Neon · High$/)
    expect(
      meta.querySelector('[data-slot="model-name"] img')
    ).toHaveAttribute('src', '/models/gemini.svg')
  })
})
