/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PresenceExecution } from './types'

const { relaunchExecution } = vi.hoisted(() => ({
  relaunchExecution: vi.fn(),
}))
vi.mock('@/lib/client/delivery', () => ({
  deliveryClient: { relaunchExecution },
}))

import { EarlierAgents } from './execution-list'
import {
  defaultRetryModel,
  RetryLaunches,
  retryModelOptions,
  SAME_MODEL,
} from './retry-launch'

function agent(
  id: string,
  overrides: Partial<PresenceExecution> = {}
): PresenceExecution {
  return {
    id,
    parentId: 'lead',
    depth: 1,
    startedAt: 1,
    finishedAt: null,
    lastActivityAt: 1,
    state: 'live',
    live: true,
    harnessName: 'Codex',
    harnessIconKey: null,
    harnessKey: 'codex',
    modelKey: 'gpt-6.2-terra',
    modelName: 'GPT 6.2 Terra',
    modelIconKey: null,
    title: id,
    todos: [],
    taskCounts: { total: 0, completed: 0, inProgress: 0 },
    role: 'implementer',
    reasoning: null,
    currentTask: null,
    ...overrides,
  }
}

const failed = (id: string) =>
  agent(id, {
    title: `Task ${id}`,
    state: 'ended',
    live: false,
    outcome: 'failed',
    startedAt: 1,
    finishedAt: 400,
    todos: [{ id: 't', title: 'Seeded step', status: 'pending' }],
    taskCounts: { total: 1, completed: 0, inProgress: 0 },
    endReason: { reason: 'crashed', detail: 'model is not supported' },
    runtime: {
      provider: 'codex',
      authority: 'projects',
      accessMode: null,
      metadata: {
        endFace: { reason: 'never started', resetsAt: null, cause: 'model' },
      },
    },
  })

const sonnet = agent('s', {
  harnessName: 'Claude Code',
  harnessKey: 'claude-code',
  modelKey: 'sonnet-5',
  modelName: 'Sonnet 5',
  lastActivityAt: 300,
})
const opus = agent('o', {
  harnessName: 'Claude Code',
  harnessKey: 'claude-code',
  modelKey: 'opus-5',
  modelName: 'Opus 5',
  live: false,
  state: 'ended',
  outcome: 'completed',
  lastActivityAt: 350,
})

beforeEach(() => {
  relaunchExecution.mockReset()
  relaunchExecution.mockImplementation(async (id: string) => ({
    data: { executionId: `${id}-retry` },
    error: null,
  }))
})

describe('retry model options', () => {
  it('offers models other agents ran on, live first, without the failed model', () => {
    const options = retryModelOptions(
      [failed('a')],
      [failed('a'), opus, sonnet, agent('same')]
    )
    expect(options.map((option) => option.label)).toEqual([
      'Sonnet 5',
      'Opus 5',
    ])
    expect(options[0]).toMatchObject({
      harness: 'claude-code',
      model: 'sonnet-5',
    })
  })

  it('leaves out a model whose harness is not known', () => {
    const unknown = agent('u', {
      harnessKey: null,
      modelKey: 'gpt-7',
      modelName: 'GPT 7',
    })
    expect(retryModelOptions([failed('a')], [unknown, sonnet])).toHaveLength(1)
  })

  it('names the harness when two share a model name', () => {
    const other = agent('x', {
      harnessName: 'OpenCode',
      harnessKey: 'opencode',
      modelKey: 'sonnet-5',
      modelName: 'Sonnet 5',
    })
    expect(
      retryModelOptions([failed('a')], [sonnet, other]).map((o) => o.label)
    ).toEqual(['Sonnet 5 · Claude Code', 'Sonnet 5 · OpenCode'])
  })

  it('moves off the model only when the model was the problem', () => {
    const options = retryModelOptions([failed('a')], [sonnet])
    expect(defaultRetryModel('model not available', options)).toBe(
      options[0]!.value
    )
    expect(defaultRetryModel('out of quota', options)).toBe(options[0]!.value)
    expect(defaultRetryModel('never connected', options)).toBe(SAME_MODEL)
    expect(defaultRetryModel('model not available', [])).toBe(SAME_MODEL)
  })
})

describe('Retry on launch failures', () => {
  it('offers Retry again when a new failure joins the same row', async () => {
    const { rerender } = render(
      <EarlierAgents executions={[failed('a'), sonnet]} now={500} />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Retry this launch' }))
    fireEvent.click(screen.getByRole('button', { name: 'Start retry' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Retrying')

    rerender(<EarlierAgents executions={[failed('a2'), sonnet]} now={500} />)
    expect(
      screen.getByRole('button', { name: 'Retry this launch' })
    ).toBeInTheDocument()
  })

  it('retries every failed task in the row on the picked model', async () => {
    render(
      <EarlierAgents
        executions={[failed('a'), failed('b'), sonnet]}
        now={500}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Retry 2 launches' }))
    const picker = screen.getByRole('combobox', { name: 'Run on' })
    // The model was not available, so the picker starts on another one.
    expect(picker).toHaveDisplayValue('Sonnet 5')
    fireEvent.click(screen.getByRole('button', { name: 'Retry 2' }))

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Retrying 2 on Sonnet 5'
    )
    expect(relaunchExecution.mock.calls).toEqual([
      ['a', { harness: 'claude-code', model: 'sonnet-5' }],
      ['b', { harness: 'claude-code', model: 'sonnet-5' }],
    ])
  })

  it('keeps the same model when asked, and sends no model', async () => {
    render(<RetryLaunches rows={[failed('a')]} pool={[sonnet]} cause={null} />)
    fireEvent.click(screen.getByRole('button', { name: 'Retry this launch' }))
    expect(screen.getByRole('combobox', { name: 'Run on' })).toHaveDisplayValue(
      'Same model (GPT 6.2 Terra)'
    )
    fireEvent.click(screen.getByRole('button', { name: 'Start retry' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Retrying')
    expect(relaunchExecution).toHaveBeenCalledWith('a', {})
  })

  it('says which retries did not start and why', async () => {
    relaunchExecution
      .mockResolvedValueOnce({ data: { executionId: 'a2' }, error: null })
      .mockResolvedValueOnce({
        data: null,
        error: {
          code: 'projects/machine-offline',
          message: 'hz-build is offline.',
        },
      })
    render(
      <RetryLaunches
        rows={[failed('a'), failed('b')]}
        pool={[sonnet]}
        cause="model not available"
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Retry 2 launches' }))
    fireEvent.click(screen.getByRole('button', { name: 'Retry 2' }))
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Retrying 1 of 2. The rest did not start: hz-build is offline.'
      )
    )

    // Pressing again only sends the one that did not start.
    fireEvent.click(screen.getByRole('button', { name: 'Start retry' }))
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Retrying 2 on Sonnet 5'
    )
    expect(relaunchExecution.mock.calls.map(([id]) => id)).toEqual([
      'a',
      'b',
      'b',
    ])
  })

  it('lets one task in the row be retried on its own', () => {
    render(<EarlierAgents executions={[failed('a'), failed('b')]} now={500} />)
    fireEvent.click(
      screen.getByRole('button', {
        name: '2 launches failed: model not available',
      })
    )
    expect(
      screen.getAllByRole('button', { name: 'Retry this launch' })
    ).toHaveLength(2)
    expect(screen.getAllByRole('button', { name: /^Retry/ })).toHaveLength(3)
  })
})
