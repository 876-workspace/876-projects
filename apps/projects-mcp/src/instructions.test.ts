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
  it('requires restored adapter observation on crash recovery, continuation and takeover', () => {
    expect(PROJECTS_SERVER_INSTRUCTIONS).toContain(
      'After crash, manual resume or takeover'
    )
    expect(PROJECTS_SERVER_INSTRUCTIONS).toContain(
      'confirm the runtime adapter observes the actual native session/host'
    )
    expect(PROJECTS_SERVER_INSTRUCTIONS).not.toContain(
      'new observed lease plus subsequent renewal'
    )
    expect(source).toContain('a later increased leaseObservedAt from renewal')
    expect(source).toContain('one authoritative adapter binding per execution')
    expect(source).toContain('Never cycle execution status')
    expect(source).toContain('replacement roots have no parentExecutionId')
    for (const file of ['AGENTS.md', 'CLAUDE.md'])
      expect(readFileSync(resolve(root, file), 'utf8')).toContain(
        'Crash recovery, manual resume, continuation and takeover'
      )
  })
  it('requires progress reconciliation and readback before status replies', () => {
    expect(PROJECTS_SERVER_INSTRUCTIONS).toContain(
      'reconcile before progress replies'
    )
    expect(PROJECTS_SERVER_INSTRUCTIONS).toContain(
      'read back current Run counts and work'
    )
    expect(source).toContain('before every progress/status reply and handoff')
    expect(source).toContain('read run_tasks_list and')
    expect(source).toContain('run_steps_list')
    expect(source).toContain('Waiting for rollout is not active implementation')
    expect(source).toContain('does not excuse skipping working task/step tools')
  })
  it('requires observed root presence through delegation and verification', () => {
    expect(PROJECTS_SERVER_INSTRUCTIONS).toContain(
      'Register the root before delegation'
    )
    expect(PROJECTS_SERVER_INSTRUCTIONS).toContain(
      'keep it running through integration, verification, reconciliation, and Run completion'
    )
    expect(PROJECTS_SERVER_INSTRUCTIONS).toContain(
      'check execution_runtime_state_get only when asserting Live state'
    )
    expect(PROJECTS_SERVER_INSTRUCTIONS).toContain(
      'observes presence out-of-band while native work continues; idle sessions are not Live'
    )
    expect(PROJECTS_SERVER_INSTRUCTIONS).toContain(
      'Never infer Live from writes, attachment'
    )
    expect(PROJECTS_SERVER_INSTRUCTIONS).not.toContain(
      'verify its observed lease in delivery_live_scopes_list'
    )
    expect(PROJECTS_SERVER_INSTRUCTIONS).not.toContain(
      'renew leases while native work continues'
    )
  })
  it('preserves planning boundaries and mandatory tracking', () => {
    expect(source).toContain('Live cards have one progress denominator')
    expect(source).toContain('A root must never appear as its own subagent')
    expect(source).toContain("reconcile only the current Run's task attempts")
    expect(PROJECTS_SERVER_INSTRUCTIONS).toContain(
      'Before substantive work, read the complete guide'
    )
    expect(source).toContain('Never create Milestones from plan headings')
    expect(source).toContain('immutable Wiki revisions')
    expect(source).toContain('continuation, follow-up, or replacement lineage')
    expect(PROJECTS_SERVER_INSTRUCTIONS).toContain(
      'Never copy model identity from a prior Run, parent, child, or provider default'
    )
    expect(PROJECTS_SERVER_INSTRUCTIONS).toContain(
      '876 Projects usage and verified Live presence are mandatory for all repository work'
    )
    expect(source).toContain('or rich artifacts')
    expect(PROJECTS_SERVER_INSTRUCTIONS).toContain(
      'Silence never implies completion or failure'
    )
    expect(source).toContain('ten related candidates')
  })

  it('requires automatic record creation and active recovery without bypass', () => {
    expect(PROJECTS_SERVER_INSTRUCTIONS).toContain(
      'create missing ones automatically within scope'
    )
    expect(PROJECTS_SERVER_INSTRUCTIONS).toContain(
      'active repair while authorized work continues'
    )
    expect(PROJECTS_SERVER_INSTRUCTIONS).toContain('one focused lookup')
    expect(PROJECTS_SERVER_INSTRUCTIONS).toContain(
      'Deferred metadata never satisfies tracking or Live requirements'
    )
    expect(PROJECTS_SERVER_INSTRUCTIONS).toContain('.876/pending-tracking/')
  })

  it('establishes distributed reporting with centralized governance', () => {
    expect(PROJECTS_SERVER_INSTRUCTIONS).toContain(
      'Workers report their own execution state directly'
    )
    expect(PROJECTS_SERVER_INSTRUCTIONS).toContain(
      'orchestrators govern shared Issues, Runs, Milestones'
    )
    expect(PROJECTS_SERVER_INSTRUCTIONS).toContain('876 mcp discover')
    expect(PROJECTS_SERVER_INSTRUCTIONS).toContain('sync / ensure')
    expect(PROJECTS_SERVER_INSTRUCTIONS).toContain(
      'never hand-edit harness configs'
    )
  })

  it('matches the single protocol source and stays inside the token budgets', () => {
    const [runtime, guide] = source.split('\n<!-- detailed-guide -->\n')
    const portable = readFileSync(
      resolve(root, '.claude/rules/876-projects-mcp.md'),
      'utf8'
    )
    expect(guide.trim()).not.toBe('')
    expect(PROJECTS_SERVER_INSTRUCTIONS.trim()).toBe(runtime.trim())
    expect(portable.trimEnd()).toBe(source)
    expect(
      realpathSync(resolve(root, '.claude/rules/876-projects-mcp.md'))
    ).toBe(realpathSync(resolve(root, '.agents/rules/876-projects-mcp.md')))
    expect(runtime.trim().split(/\s+/).length).toBeLessThanOrEqual(450)
    expect(portable.trim().split(/\s+/).length).toBeLessThanOrEqual(5000)
  })
})
