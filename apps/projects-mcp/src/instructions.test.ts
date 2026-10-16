import { readFileSync, realpathSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PROJECTS_SERVER_INSTRUCTIONS } from './instructions'

const root = resolve(import.meta.dirname, '../../..')
const source = readFileSync(
  resolve(root, '.agents/rules/876-projects-mcp.md'),
  'utf8'
).trimEnd()

describe('generated Projects guidance', () => {
  it('keeps observer-owned presence outside model-maintained work', () => {
    expect(source).toContain('zero model heartbeat/lease')
    expect(source).toContain('only when runtime state explicitly selects')
    expect(source).toContain(
      'Runtime telemetry cannot prove tests, review, acceptance or Run completion'
    )
    expect(source).not.toContain('a later increased leaseObservedAt')
    expect(source).not.toContain('verify a new observed execution lease')
    for (const file of ['AGENTS.md', 'CLAUDE.md'])
      expect(readFileSync(resolve(root, file), 'utf8')).toContain(
        'Runtime presence is observed out of band'
      )
  })
  it('preserves semantic tracking, identity, recovery and completion boundaries', () => {
    for (const phrase of [
      'run_tasks_sync',
      'run_tasks_list',
      'actual HarnessSession ID',
      'before progress replies/handoff',
      'Unknown stays unknown',
      'actual executionPattern',
      'never reopen terminal records',
      'finalizingExecutionId',
      'trusted bootstrap',
      'execution_delegate',
      'immutable history',
      'Capture/Plan without an artificial implementation Run',
    ])
      expect(source.toLowerCase()).toContain(phrase.toLowerCase())
  })
  it('keeps the legacy guide conditional and available', () => {
    const legacy = readFileSync(
      resolve(root, '.agents/compat/876-projects-legacy-presence.md'),
      'utf8'
    )
    expect(legacy).toContain(
      'Load only when runtime state explicitly selects legacy lease mode'
    )
    expect(legacy).toContain('leaseObservedAt')
  })
  it('matches the canonical source, mirrors and token budgets', () => {
    const [runtime, guide] = source.split('\n<!-- detailed-guide -->\n')
    expect(guide.trim()).not.toBe('')
    expect(PROJECTS_SERVER_INSTRUCTIONS.trim()).toBe(runtime.trim())
    expect(
      realpathSync(resolve(root, '.claude/rules/876-projects-mcp.md'))
    ).toBe(realpathSync(resolve(root, '.agents/rules/876-projects-mcp.md')))
    expect(runtime.trim().split(/\s+/).length).toBeLessThanOrEqual(450)
    expect(source.split(/\s+/).length).toBeLessThanOrEqual(5000)
  })
})
