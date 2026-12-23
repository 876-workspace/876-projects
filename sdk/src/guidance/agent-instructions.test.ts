import { describe, expect, it } from 'vitest'

import {
  AGENT_INSTRUCTIONS,
  MCP_INSTRUCTIONS,
  ORCHESTRATOR_INSTRUCTIONS,
  WORKER_INSTRUCTIONS,
} from './agent-instructions.js'

const LEGACY_TOOLS = [
  'brief_context',
  'execution_context',
  'run_context',
  'work_context_get',
  'project_overview_get',
  'software_context',
  'guidance_resolve',
  'guidance_get',
  'session_start',
  'session_update',
  'session_end',
  'delegation_status',
  'delegation_wait',
  'execution_report_submit',
  'docs_check',
  'docs_write',
  'docs_init',
  'phase_docs_draft',
  'plan_import',
  'plan_links_update',
  'access_request(',
  'runs_create',
  'run_steps_create',
  'briefs_create',
]

describe('MCP instructions', () => {
  it('stays within 2,500 characters and names the six tools', () => {
    expect(MCP_INSTRUCTIONS.length).toBeLessThanOrEqual(2500)
    for (const tool of [
      'projects_context',
      'projects_read',
      'projects_write',
      'projects_describe',
      'projects_workflow',
      'projects_session',
    ])
      expect(MCP_INSTRUCTIONS).toContain(tool)
  })

  it.each([
    ['server instructions', MCP_INSTRUCTIONS],
    ['agent defaults', AGENT_INSTRUCTIONS],
    ['worker defaults', WORKER_INSTRUCTIONS],
    ['orchestrator defaults', ORCHESTRATOR_INSTRUCTIONS],
  ])('%s name no legacy tool', (_name, text) => {
    for (const tool of LEGACY_TOOLS) expect(text).not.toContain(tool)
  })

  it('tells the orchestrator to read worker state through projects_read', () => {
    expect(ORCHESTRATOR_INSTRUCTIONS).toContain(
      'Before you tell anyone that a worker is running, finished or failed, read it (projects_read resource delegation).'
    )
  })

  it('sends work for a cloud agent through a handoff', () => {
    expect(ORCHESTRATOR_INSTRUCTIONS).toContain('eight76 handoff create')
    expect(ORCHESTRATOR_INSTRUCTIONS).toContain('work_handoff')
    // A worker never hands its Brief on.
    expect(WORKER_INSTRUCTIONS).not.toContain('handoff create')
  })

  it('documents automatic status flow, open-decision marking, import flags, and plan.reconcile once per surface', () => {
    const surfaces = [
      MCP_INSTRUCTIONS,
      AGENT_INSTRUCTIONS,
      WORKER_INSTRUCTIONS,
      ORCHESTRATOR_INSTRUCTIONS,
    ]
    const statusSentence =
      'Statuses of Briefs, phases, Runs, Issues, Plans and Goals follow from final reports and Run completion on their own.'
    const decisionsSentence =
      'Starting implementation accepts agreed Decisions; an open Decision blocks only its own part, so propose a default for each and keep going elsewhere.'

    // Each shared sentence appears once across the agent-instructions surface, never duplicated.
    expect(surfaces.filter((text) => text.includes(statusSentence))).toEqual([
      MCP_INSTRUCTIONS,
    ])
    expect(
      surfaces.filter((text) => text.includes(decisionsSentence))
    ).toEqual([ORCHESTRATOR_INSTRUCTIONS])

    // Where Decisions are described, guidance explains how to mark a Decision open.
    expect(ORCHESTRATOR_INSTRUCTIONS).toContain('kind: "open-question"')
    expect(ORCHESTRATOR_INSTRUCTIONS).toContain('OPEN:')
    expect(ORCHESTRATOR_INSTRUCTIONS).toContain(
      'recommended default in the decision text'
    )
    expect(ORCHESTRATOR_INSTRUCTIONS).toContain('--issue and --goal')
    expect(ORCHESTRATOR_INSTRUCTIONS).toContain(
      'plan.reconcile workflow (dryRun)'
    )
  })
})
