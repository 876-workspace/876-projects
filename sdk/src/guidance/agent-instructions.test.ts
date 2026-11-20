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

  it('documents automatic status flow, open-decision scoping, import flags, and plan.reconcile', () => {
    for (const text of [
      MCP_INSTRUCTIONS,
      AGENT_INSTRUCTIONS,
      WORKER_INSTRUCTIONS,
      ORCHESTRATOR_INSTRUCTIONS,
    ]) {
      expect(text).toContain(
        'Statuses of Briefs, phases, Runs, Issues, Plans and Goals follow from final reports and Run completion on their own.'
      )
    }
    for (const text of [
      MCP_INSTRUCTIONS,
      AGENT_INSTRUCTIONS,
      ORCHESTRATOR_INSTRUCTIONS,
    ]) {
      expect(text).toContain('Starting implementation accepts agreed Decisions')
      expect(text).toContain('open Decision blocks only its own part')
    }
    expect(ORCHESTRATOR_INSTRUCTIONS).toContain('--issue and --goal')
    expect(ORCHESTRATOR_INSTRUCTIONS).toContain(
      'plan.reconcile workflow (dryRun)'
    )
  })
})
