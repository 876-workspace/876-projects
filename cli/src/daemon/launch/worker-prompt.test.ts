import { describe, expect, it } from 'vitest'

import {
  AGENT_TYPES,
  SHARED_AGENT_LINES,
  resolveAgentType,
} from '@876/projects/agent-types'

import { buildLaunchPreamble } from './worker-prompt.js'

describe('buildLaunchPreamble', () => {
  const brief = {
    key: 'PRJ-42',
    title: 'Refactor parser',
    id: 'brf_123',
    objective: 'Improve parser performance by 20%',
    scopePaths: ['src/parser.ts', 'src/lexer.ts'],
    forbiddenPaths: ['src/legacy/**'],
  }

  it('matches guidance/runtime-text.md §2 without a continuation note', () => {
    expect(
      buildLaunchPreamble({
        type: AGENT_TYPES.implementer,
        brief,
        cwd: '/path/to/project',
      })
    ).toBe(
      'You are a delegated worker for 876 Projects on Brief PRJ-42 ("Refactor parser"), id brf_123.\n' +
        'First call the 876-projects tool projects_context with brief "brf_123". It is your full assignment and records you on the Brief.\n' +
        'Objective: Improve parser performance by 20%\n' +
        'Scope: src/parser.ts, src/lexer.ts. Do not edit: src/legacy/**.\n' +
        'Work in /path/to/project. Do not commit, push, switch branches, stash or reset. Run formatters and lint fixes only on files you changed.\n' +
        "Keep your plan in your harness's native todo tool (TodoWrite, update_plan, update_steps, write_todos or todowrite) as you go; hooks sync it to 876.\n" +
        'Before reporting implementation work in a pnpm workspace, run the checks the Brief and its rules name, and only those. If they name none, run eight76 check --changed from your worktree. Report the exact commands and observed results.\n' +
        'Before you stop for any reason, call the execution.report workflow (status final, or partial naming the blocker), then projects_session end.\n' +
        'If 876 refuses a call or its tools are unavailable, do the work anyway, note the 876 problem in your report, and end your reply with a report: what changed, each check as command, result, and observed or not run, and what is left.'
    )
  })

  it.each(['claude', 'Claude Code'])(
    'puts native tools first for %s',
    (harness) => {
      const lines = buildLaunchPreamble({
        type: AGENT_TYPES.implementer,
        brief,
        cwd: '/w',
        harness,
      }).split('\n')
      expect(lines).toContain(SHARED_AGENT_LINES.claudeTodo)
      expect(lines.indexOf(SHARED_AGENT_LINES.todoWithSession)).toBeGreaterThan(
        lines.indexOf(SHARED_AGENT_LINES.claudeTodo)
      )
      expect(lines).not.toContain(SHARED_AGENT_LINES.todo)
    }
  )

  it('keeps native tools available without MCP', () => {
    const lines = buildLaunchPreamble({
      type: AGENT_TYPES.implementer,
      brief,
      cwd: '/w',
      harness: 'claude',
      includeBriefBody: true,
    }).split('\n')
    expect(lines).toContain(SHARED_AGENT_LINES.claudeTodo)
    expect(lines).not.toContain(SHARED_AGENT_LINES.todoWithSession)
    expect(lines).not.toContain(SHARED_AGENT_LINES.todo)
  })

  it('gives an orchestrator its rights and no worker limits', () => {
    expect(
      buildLaunchPreamble({
        type: AGENT_TYPES.orchestrator,
        brief,
        cwd: '/path/to/project',
      })
    ).toBe(
      'You are the orchestrator of this delivery for 876 Projects, on Brief PRJ-42 ("Refactor parser"), id brf_123.\n' +
        'Objective: Improve parser performance by 20%\n' +
        'First call the 876-projects tool projects_context with brief "brf_123". It is your full assignment and records you on the Brief.\n' +
        'Work in /path/to/project.\n' +
        'You may commit and push the branches of this delivery. Merge or deploy only when an approval in projects_context or the person who launched you says so.\n' +
        'Launch workers with eight76 delegate, review their changes, and commit them yourself.\n' +
        "Keep your plan in your harness's native todo tool (TodoWrite, update_plan, update_steps, write_todos or todowrite) as you go; hooks sync it to 876.\n" +
        'Before you stop for any reason, call the execution.report workflow (status final, or partial naming the blocker), then projects_session end.\n' +
        'If 876 refuses a call or its tools are unavailable, do the work anyway, note the 876 problem in your report, and end your reply with a report: what changed, each check as command, result, and observed or not run, and what is left.'
    )
  })

  it('shows the launch instructions after the Brief', () => {
    const text = buildLaunchPreamble({
      type: AGENT_TYPES.orchestrator,
      brief: { ...brief, bodyMarkdown: '# Brief body' },
      cwd: '/w',
      includeBriefBody: true,
      continuationNote: '  Merge main first.  ',
    })
    expect(text.split('\n').slice(-6)).toEqual([
      '',
      'Full Brief (included because 876 MCP tools are not configured for this route):',
      '# Brief body',
      '',
      'Instructions for this launch:',
      'Merge main first.',
    ])
  })

  it('fills empty fields', () => {
    const text = buildLaunchPreamble({
      type: AGENT_TYPES.implementer,
      brief: { ...brief, objective: null, scopePaths: [], forbiddenPaths: [] },
      cwd: '/w',
    })
    expect(text).toContain('Objective: as the Brief says')
    expect(text).toContain(
      'Scope: as the Brief says. Do not edit: nothing listed.'
    )
  })

  it('inserts the Codex goal line only for codex with goal allow and a non-empty objective', () => {
    const withGoal = buildLaunchPreamble({
      type: AGENT_TYPES.implementer,
      brief: { ...brief, objective: '  Improve \n  parser   performance  ' },
      cwd: '/w',
      harness: 'codex',
      goal: 'allow',
    })
    expect(withGoal.split('\n')[0]).toBe(
      'Before anything else, call create_goal with this objective: Improve parser performance'
    )
    expect(withGoal.split('\n')[1]).toBe(
      'You are a delegated worker for 876 Projects on Brief PRJ-42 ("Refactor parser"), id brf_123.'
    )

    expect(
      buildLaunchPreamble({
        type: AGENT_TYPES.implementer,
        brief,
        cwd: '/w',
        harness: 'codex',
        goal: 'ask',
      })
    ).not.toContain('call create_goal')

    expect(
      buildLaunchPreamble({
        type: AGENT_TYPES.implementer,
        brief,
        cwd: '/w',
        harness: 'claude',
        goal: 'allow',
      })
    ).not.toContain('call create_goal')

    expect(
      buildLaunchPreamble({
        type: AGENT_TYPES.implementer,
        brief: { ...brief, objective: '   ' },
        cwd: '/w',
        harness: 'codex',
        goal: 'allow',
      })
    ).not.toContain('call create_goal')
  })

  it('tells delegated workers in preamble to keep working and note the problem when 876 refuses a call', () => {
    const preamble = buildLaunchPreamble({
      type: AGENT_TYPES.implementer,
      brief: {
        key: 'PRJ-181',
        title: 'Do work',
        id: 'brf_181',
        objective: 'Ship changes',
        scopePaths: [],
        forbiddenPaths: [],
      },
      cwd: '/work',
    })
    expect(preamble).toMatch(/refus/i)
    expect(preamble).toMatch(/report/i)
  })

  const shared = [
    "Keep your plan in your harness's native todo tool (TodoWrite, update_plan, update_steps, write_todos or todowrite) as you go; hooks sync it to 876.",
    'Before you stop for any reason, call the execution.report workflow (status final, or partial naming the blocker), then projects_session end.',
  ]

  it.each([
    [
      'reviewer',
      'You are a delegated reviewer',
      'Do not change any file.',
      false,
    ],
    [
      'verifier',
      'You are a delegated verifier',
      'Do not change any file.',
      false,
    ],
    [
      'researcher',
      'You are a delegated researcher',
      'Do not change any file.',
      false,
    ],
    [
      'planner',
      'You are a delegated planner',
      'Change only files under plans/.',
      false,
    ],
    [
      'documenter',
      'You are a delegated writer',
      'Change only documentation and 876 records.',
      false,
    ],
    ['implementer', 'You are a delegated worker', 'Do not commit, push', true],
  ] as const)(
    'gives a %s its own lines once and the shared lines once',
    (key, opening, bound, check) => {
      const lines = buildLaunchPreamble({
        type: AGENT_TYPES[key],
        brief,
        cwd: '/w',
      }).split('\n')
      expect(lines[0]).toMatch(new RegExp(`^${opening} for 876 Projects`))
      expect(lines.find((line) => line.startsWith('Work in /w.'))).toContain(
        bound
      )
      for (const line of shared)
        expect(lines.filter((entry) => entry === line)).toHaveLength(1)
      expect(
        lines.some((line) => line.includes('eight76 check --changed'))
      ).toBe(check)
      expect(lines.some((line) => line.includes('You may commit'))).toBe(false)
    }
  )

  it('adds the extra instructions of a type and names a custom type', () => {
    const resolved = resolveAgentType('security-reviewer', {
      custom: [
        {
          key: 'security-reviewer',
          name: 'Security reviewer',
          base: 'reviewer',
          instructions: 'Check every input for injection.',
        },
      ],
    })
    if (!('type' in resolved)) throw new Error(resolved.error)
    const text = buildLaunchPreamble({ type: resolved.type, brief, cwd: '/w' })
    expect(text).toContain(
      'You are a delegated security reviewer for 876 Projects'
    )
    expect(text).toContain('Check every input for injection.')
    expect(text).toContain('Do not change any file.')
  })
})
