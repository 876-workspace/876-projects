/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { WorkerRow } from './execution-list'
import type { PresenceExecution } from './types'

function worker(depth: number): PresenceExecution {
  return {
    id: `w${depth}`,
    parentId: depth ? `w${depth - 1}` : null,
    depth,
    startedAt: 1,
    finishedAt: null,
    lastActivityAt: 1,
    state: 'live',
    live: true,
    harnessName: 'Codex',
    harnessIconKey: null,
    modelName: null,
    modelIconKey: null,
    title: `https://example.com/${'a'.repeat(200)}`,
    todos: [],
    taskCounts: { total: 0, completed: 0, inProgress: 0 },
    role: 'worker',
    reasoning: null,
    currentTask: null,
  }
}

describe('WorkerRow nesting', () => {
  it('is never a card at any depth and caps the indent', () => {
    const { container } = render(
      <ol>
        {[0, 1, 4].map((depth) => (
          <WorkerRow
            key={depth}
            execution={worker(depth)}
            depth={depth}
            now={2}
          />
        ))}
      </ol>
    )
    const rows = container.querySelectorAll<HTMLElement>('li')
    for (const row of rows) {
      expect(row).not.toHaveClass('border', 'p-3', 'rounded-[14px]')
      expect(row).toHaveClass('agent-rail', 'min-w-0')
    }
    expect(rows[0].style.marginInlineStart).toBe('')
    expect(rows[2].style.marginInlineStart).toBe('24px')
  })

  it('wraps a long clickable title instead of truncating it', () => {
    render(
      <WorkerRow execution={worker(1)} depth={1} now={2} onSelect={() => {}} />
    )
    const button = screen.getByRole('button', {
      name: /^https:\/\/example\.com/,
    })
    expect(button).not.toHaveClass('truncate')
    const title = screen.getByTestId('worker-title')
    expect(title).toHaveClass('line-clamp-2')
    expect(title).not.toHaveClass('truncate')
    expect(title).toHaveAttribute('title', worker(1).title)
  })

  it('shows the summary only when present', () => {
    const { rerender } = render(
      <WorkerRow
        execution={{ ...worker(0), summary: 'Wired the retry path.' }}
        depth={0}
        now={2}
      />
    )
    expect(screen.getByTestId('worker-summary')).toHaveTextContent(
      'Wired the retry path.'
    )
    rerender(<WorkerRow execution={worker(0)} depth={0} now={2} />)
    expect(screen.queryByTestId('worker-summary')).toBeNull()
  })

  it('prefers the harness mark over the model mark and tints with the brand', () => {
    render(
      <WorkerRow
        execution={{
          ...worker(0),
          modelName: 'GPT 6.1 Terra',
          modelIconKey: 'providers/openai',
          harnessIconKey: 'harnesses/codex-cli',
        }}
        depth={0}
        now={2}
      />
    )
    const avatar = screen.getByRole('img', { name: 'GPT 6.1 Terra · Codex' })
    expect(avatar.querySelector('img')).toHaveAttribute(
      'src',
      '/harnesses/codex-cli.svg'
    )
    expect(avatar.style.getPropertyValue('--agent-accent')).toBe('#3b6cff')
  })
})

describe('WorkerRow expansion', () => {
  const base = (): PresenceExecution => ({
    ...worker(1),
    title: 'Fix the card',
    role: 'general-purpose',
    currentTask: 'Editing the card',
    stage: 'verifying',
    todos: [{ id: 't1', title: 'Write tests', status: 'in-progress' }],
  })

  it('expands in place to the current task, stage, todos and a session link', () => {
    const picked: string[] = []
    render(
      <WorkerRow
        execution={base()}
        depth={1}
        now={2}
        onSelect={(id) => picked.push(id)}
      />
    )
    const toggle = screen.getByRole('button', {
      name: 'Show todos for Fix the card',
    })
    expect(toggle).toHaveClass('size-11')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Stage: Verifying')).toBeInTheDocument()
    expect(screen.getByText('Now: Editing the card')).toBeInTheDocument()
    expect(screen.getByText('Write tests')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Open session' }))
    expect(picked).toEqual(['w1'])
  })

  it('does not show a role that every sub-agent shares', () => {
    render(<WorkerRow execution={base()} depth={1} now={2} />)
    expect(screen.queryByText(/General purpose/i)).not.toBeInTheDocument()
  })
})

describe('WorkerRow activity line', () => {
  it('shows the activity with an honest age and nothing when absent', () => {
    const live = {
      ...worker(1),
      title: 'Fix the card',
      activity: {
        text: 'Editing agent-row.tsx',
        kind: 'editing',
        at: 100,
        title: null,
      },
    }
    const { rerender } = render(
      <WorkerRow execution={live} depth={1} now={190} />
    )
    expect(screen.getByText('Editing agent-row.tsx')).toBeInTheDocument()
    expect(screen.getByText(/1m ago/)).toBeInTheDocument()
    rerender(
      <WorkerRow execution={{ ...live, activity: null }} depth={1} now={190} />
    )
    expect(screen.queryByTestId('agent-current-task')).not.toBeInTheDocument()
  })
})
