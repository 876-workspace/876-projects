import { describe, expect, it } from 'vitest'
import {
  cleanWorkName,
  resolveWorkName,
  summarizeWork,
  workNameCandidates,
} from './agent-work-name.js'

const RUN = 'Resume PROJ restructure: delegate PROJ-61, PROJ-59 to Codex'

describe('cleanWorkName', () => {
  it.each([
    ['PROJ-61 goals over MCP', 'Goals over MCP'],
    ['PROJ-61: x', 'X'],
    ['PROJ-61, PROJ-59 - fix sync', 'Fix sync'],
    [
      'PROJ-61 goals over MCP + Feature work-item type (Codex)',
      'Goals over MCP + Feature work-item type',
    ],
    ['Goals over MCP · PROJ-61', 'Goals over MCP'],
    ['Goals over MCP (Claude Code) · PROJ-61', 'Goals over MCP'],
    ['goals over MCP (gpt-5.5)', 'goals over MCP'],
    [RUN, RUN],
    ['  spaced \n out  ', 'spaced out'],
  ])('%s -> %s', (raw, expected) => {
    expect(cleanWorkName(raw)).toBe(expected)
  })
})

describe('workNameCandidates', () => {
  const worker = {
    isRoot: false,
    runTitle: RUN,
    issueTitle: RUN,
    parentTitle: 'Orchestrate',
  }
  it('follows the precedence for workers', () => {
    const all = {
      ...worker,
      sessionTitle: 'PROJ-61 goals over MCP + Feature work-item type (Codex)',
      briefTitle: 'Brief name',
      taskTitle: 'Task name',
      assignedIssueTitle: 'Issue name',
      currentTask: 'Current step',
      pendingTask: 'Next step',
      doneTask: 'Last step',
    }
    expect(workNameCandidates(all)).toEqual([
      'Goals over MCP + Feature work-item type',
      'Brief name',
      'Task name',
      'Issue name',
      'Current step',
      'Next step',
      'Last step',
      'Untitled work',
    ])
  })
  it('skips generic, placeholder, parent, Run and issue titles', () => {
    for (const sessionTitle of [
      'general-purpose',
      'subagent',
      'codex session',
      'Untitled work',
      'gpt-5.5',
      RUN,
      RUN.toUpperCase(),
      'Orchestrate',
      'implementer',
    ])
      expect(
        resolveWorkName({
          ...worker,
          sessionTitle,
          role: 'implementer',
          reserved: ['gpt-5.5'],
          taskTitle: 'PROJ-59 Feature work-item type (Codex)',
        })
      ).toBe('Feature work-item type')
  })
  it('falls through each step to Untitled work', () => {
    expect(resolveWorkName(worker)).toBe('Untitled work')
    expect(resolveWorkName({ ...worker, doneTask: 'Done one' })).toBe(
      'Done one'
    )
    expect(
      resolveWorkName({ ...worker, pendingTask: 'P', doneTask: 'D' })
    ).toBe('P')
    expect(
      resolveWorkName({ ...worker, currentTask: 'C', pendingTask: 'P' })
    ).toBe('C')
    expect(resolveWorkName({ ...worker, assignedIssueTitle: RUN })).toBe(
      'Untitled work'
    )
  })
  it('keeps the Run title for roots and orchestrators', () => {
    expect(
      resolveWorkName({
        isRoot: true,
        sessionTitle: 'orchestrator',
        runTitle: RUN,
      })
    ).toBe(RUN)
    expect(
      resolveWorkName({
        isRoot: true,
        sessionTitle: 'Plan the work',
        runTitle: RUN,
      })
    ).toBe('Plan the work')
    expect(
      resolveWorkName({ isRoot: true, issueTitle: 'PROJ-1 the issue' })
    ).toBe('The issue')
  })
})

describe('summarizeWork', () => {
  it('prefers the first real source, normalised to one line', () => {
    expect(summarizeWork(null, '  Added  goals\n over MCP. ', 'note')).toBe(
      'Added goals over MCP.'
    )
  })
  it('drops auto-end boilerplate', () => {
    expect(
      summarizeWork('Auto-ended after one hour without server activity.', null)
    ).toBeNull()
    expect(
      summarizeWork(
        'Auto-ended after one hour without server activity.',
        'Real note'
      )
    ).toBe('Real note')
    expect(summarizeWork('', undefined)).toBeNull()
  })
  it('trims to about 180 characters at a word boundary', () => {
    const out = summarizeWork('word '.repeat(100))!
    expect(out.length).toBeLessThanOrEqual(181)
    expect(out.endsWith('…')).toBe(true)
    expect(out).not.toMatch(/wor…$/)
  })
})

describe('name cleaning edge cases', () => {
  it('keeps technical terms that look like issue keys', () => {
    expect(cleanWorkName('UTF-8 fix')).toBe('UTF-8 fix')
    expect(cleanWorkName('GPT-6 migration')).toBe('GPT-6 migration')
    expect(cleanWorkName('PROJ-61 goals over MCP')).toBe('Goals over MCP')
  })

  it('never uses a bare harness name as a work name', () => {
    expect(
      resolveWorkName({
        isRoot: false,
        sessionTitle: 'claude-code · APP-1',
        pendingTask: 'Fix the live card',
      })
    ).toBe('Fix the live card')
  })
})
