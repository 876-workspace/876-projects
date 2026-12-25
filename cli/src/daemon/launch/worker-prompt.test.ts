import { describe, expect, it } from 'vitest'

import { buildWorkerPreamble } from './worker-prompt.js'

describe('buildWorkerPreamble', () => {
  const brief = {
    key: 'PRJ-42',
    title: 'Refactor parser',
    id: 'brf_123',
    objective: 'Improve parser performance by 20%',
    scopePaths: ['src/parser.ts', 'src/lexer.ts'],
    forbiddenPaths: ['src/legacy/**'],
  }

  it('matches guidance/runtime-text.md §2 without a continuation note', () => {
    expect(buildWorkerPreamble({ brief, cwd: '/path/to/project' })).toBe(
      'You are a delegated worker for 876 Projects on Brief PRJ-42 ("Refactor parser"), id brf_123.\n' +
        'First call the 876-projects tool projects_context with brief "brf_123". It is your full assignment and records you on the Brief.\n' +
        'Objective: Improve parser performance by 20%\n' +
        'Scope: src/parser.ts, src/lexer.ts. Do not edit: src/legacy/**.\n' +
        'Work in /path/to/project. Do not commit, push, switch branches, stash or reset. Run formatters and lint fixes only on files you changed.\n' +
        "Keep your plan in your harness's native todo tool (TodoWrite, update_plan, update_steps, write_todos or todowrite) as you go; hooks sync it to 876.\n" +
        'Before reporting implementation work in a pnpm workspace, run eight76 check --changed from your worktree as your main check, plus any checks required by the Brief. Report the exact commands and observed results.\n' +
        'Before you stop for any reason, call the execution.report workflow (status final, or partial naming the blocker), then projects_session end.\n' +
        'If 876 refuses a call or its tools are unavailable, do the work anyway, note the 876 problem in your report, and end your reply with a report: what changed, each check as command, result, and observed or not run, and what is left.'
    )
  })

  it('adds the continuation line and fills empty fields', () => {
    const text = buildWorkerPreamble({
      brief: { ...brief, objective: null, scopePaths: [], forbiddenPaths: [] },
      cwd: '/w',
      continuationNote: 'fallback after quota on fast',
    })
    expect(text).toContain('Objective: as the Brief says')
    expect(text).toContain(
      'Scope: as the Brief says. Do not edit: nothing listed.'
    )
    expect(text).toContain(
      'This continues earlier work on the same Brief: fallback after quota on fast Continue from the existing changes; do not start over.'
    )
  })

  it('inserts the Codex goal line only for codex with goal allow and a non-empty objective', () => {
    const withGoal = buildWorkerPreamble({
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
      buildWorkerPreamble({
        brief,
        cwd: '/w',
        harness: 'codex',
        goal: 'ask',
      })
    ).not.toContain('call create_goal')

    expect(
      buildWorkerPreamble({
        brief,
        cwd: '/w',
        harness: 'claude',
        goal: 'allow',
      })
    ).not.toContain('call create_goal')

    expect(
      buildWorkerPreamble({
        brief: { ...brief, objective: '   ' },
        cwd: '/w',
        harness: 'codex',
        goal: 'allow',
      })
    ).not.toContain('call create_goal')
  })

  it('tells delegated workers in preamble to keep working and note the problem when 876 refuses a call', () => {
    const preamble = buildWorkerPreamble({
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
})
