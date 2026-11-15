import type { McpServer } from '@modelcontextprotocol/server'
import { describe, expect, it } from 'vitest'

import {
  AGENT_CAPABILITIES,
  ROLE_CAPABILITIES,
} from '@876/projects/agent-authority'
import type { ProjectsOperatorClient } from '@876/projects/operator'

import { resourceBoundDimensions } from './authorization.js'
import type { Config } from './config.js'
import {
  forToolProfile,
  MINIMAL_WORKER_TOOLS,
  ORCHESTRATOR_EXTRAS,
  WORKER_TOOLS,
} from './tool-profile.js'
import { MCP_TOOL_POLICY } from './tool-policy.js'
import { registerProjectTools } from './tool-definitions.js'
import { registerAgentSessionTools } from './agent-session-tools.js'
import { registerDelegateTools } from './delegate-tools.js'

function testConfig(): Config {
  return {
    apiUrl: 'https://projects.example',
    secretKey: 'test-secret',
    organizationId: 'org_test',
  }
}

interface RecordedTool {
  name: string
  readOnlyHint: unknown
}

function captureRegistrations(
  profile: 'agent' | 'full' | 'worker' | 'orchestrator' | 'minimal' | 'reader'
): RecordedTool[] {
  const recorded: RecordedTool[] = []
  const stub = {
    registerTool: (
      name: string,
      definition: { annotations?: { readOnlyHint?: boolean } }
    ) => {
      recorded.push({
        name,
        readOnlyHint: definition.annotations?.readOnlyHint,
      })
    },
  }
  registerProjectTools(
    forToolProfile(stub as unknown as McpServer, profile),
    {} as ProjectsOperatorClient,
    testConfig()
  )
  registerAgentSessionTools(
    forToolProfile(stub as unknown as McpServer, profile),
    {} as ProjectsOperatorClient,
    testConfig(),
    () => undefined
  )
  registerDelegateTools(
    forToolProfile(stub as unknown as McpServer, profile),
    {} as ProjectsOperatorClient,
    testConfig()
  )
  return recorded
}

describe('MCP_TOOL_POLICY structure', () => {
  it('declares access, capability, and profiles for every entry', () => {
    const entries = Object.entries(MCP_TOOL_POLICY)
    expect(entries.length).toBeGreaterThan(0)
    for (const [tool, entry] of entries) {
      expect(['read', 'write']).toContain(entry.access)
      expect(AGENT_CAPABILITIES as readonly string[]).toContain(
        entry.capability
      )
      if (entry.profiles.length === 0) {
        expect([
          'preferences_resolve',
          'decision_history',
          'release_units_list',
          'release_prepare',
          'release_update',
          'deployment_record',
          'change_entry_create',
          'deployment_rollback',
          'release_impact',
          'release_compare',
          'report_shipped',
          'report_delivery',
          'release_notes_context',
          'release_notes_update',
        ]).toContain(tool)
        continue
      }
      expect(entry.profiles.length).toBeGreaterThan(0)
      for (const profile of entry.profiles) {
        expect(['agent', 'worker', 'orchestrator', 'minimal']).toContain(
          profile
        )
      }
      if (entry.profiles.includes('minimal')) {
        expect(entry.profiles, `${tool} minimal must nest in worker`).toContain(
          'worker'
        )
      }
      if (entry.access === 'read') {
        expect(entry.unscoped, tool).toBeUndefined()
      }
    }
  })

  it('requires a resource strategy or an explicit unscoped reason for worker-visible writes', () => {
    for (const [tool, entry] of Object.entries(MCP_TOOL_POLICY)) {
      if (!entry.profiles.includes('worker') || entry.access !== 'write') {
        continue
      }
      const hasStrategy =
        (entry.resource ?? '').length > 0 || (entry.unscoped ?? '').length > 0
      expect(hasStrategy, `${tool} lacks a resource strategy`).toBe(true)
      expect(
        (entry.resource ?? '').length > 0 && (entry.unscoped ?? '').length > 0,
        `${tool} declares both resource and unscoped`
      ).toBe(false)
    }
  })

  it('keeps worker-visible writes inside worker-held capabilities', () => {
    for (const [tool, entry] of Object.entries(MCP_TOOL_POLICY)) {
      if (!entry.profiles.includes('worker') || entry.access !== 'write') {
        continue
      }
      expect(ROLE_CAPABILITIES.worker, tool).toContain(entry.capability)
    }
  })

  it('keeps orchestrator-only writes outside worker-held capabilities', () => {
    for (const [tool, entry] of Object.entries(MCP_TOOL_POLICY)) {
      if (
        !entry.profiles.includes('orchestrator') ||
        entry.profiles.includes('worker') ||
        entry.access !== 'write'
      ) {
        continue
      }
      expect(ROLE_CAPABILITIES.orchestrator, tool).toContain(entry.capability)
      if (entry.unscoped) continue
      if (ROLE_CAPABILITIES.worker.includes(entry.capability)) {
        // Dual-use capabilities (e.g. execution.delegate, also exercised by
        // the worker-visible delegate tool) must be resource-bound so the
        // handler denies workers that supply no grant-backed target.
        expect(
          resourceBoundDimensions(entry.capability).length,
          `${tool} uses a worker-held but unbound capability`
        ).toBeGreaterThan(0)
      }
    }
  })

  it('reserves execution creation and canonical knowledge for the orchestrator', () => {
    expect(MCP_TOOL_POLICY.execution_create.profiles).toEqual(['orchestrator'])
    expect(MCP_TOOL_POLICY.execution_create.capability).toBe('execution.create')
    expect(MCP_TOOL_POLICY.software_entity_upsert.profiles).toEqual([
      'orchestrator',
    ])
    expect(MCP_TOOL_POLICY.software_entity_upsert.capability).toBe(
      'software.manage'
    )
    expect(MCP_TOOL_POLICY.software_structural_seed.profiles).toEqual([
      'orchestrator',
    ])
    expect(MCP_TOOL_POLICY.software_structural_seed.capability).toBe(
      'software.manage'
    )
  })
})

describe('policy and registration consistency', () => {
  it('exposes child sessions, reports and on-demand guidance on the default surface', () => {
    const tools = captureRegistrations('agent').map((tool) => tool.name)
    for (const name of [
      'session_start',
      'session_end',
      'execution_report_submit',
      'execution_reports_list',
      'execution_report_get',
      'guidance_get',
      'guidance_resolve',
    ])
      expect(tools).toContain(name)
    expect(MCP_TOOL_POLICY.execution_report_submit.capability).toBe(
      'execution.self.write'
    )
    expect(tools).not.toContain('execution_create')
  })
  it('registers every policy tool on the full surface', () => {
    const registered = new Set(
      captureRegistrations('full').map((tool) => tool.name)
    )
    for (const tool of Object.keys(MCP_TOOL_POLICY)) {
      expect(registered, `${tool} is missing a registration`).toContain(tool)
    }
  })

  it('presents exactly the derived sets on reduced profiles', () => {
    const workerNames = captureRegistrations('worker').map((tool) => tool.name)
    expect(new Set(workerNames)).toEqual(WORKER_TOOLS)
    const orchestratorNames = captureRegistrations('orchestrator').map(
      (tool) => tool.name
    )
    expect(new Set(orchestratorNames)).toEqual(
      new Set([...WORKER_TOOLS, ...ORCHESTRATOR_EXTRAS])
    )
    const minimalNames = captureRegistrations('minimal').map(
      (tool) => tool.name
    )
    expect(new Set(minimalNames)).toEqual(MINIMAL_WORKER_TOOLS)
    expect(MINIMAL_WORKER_TOOLS.size).toBe(24)
  })

  it('agrees with registration annotations on access mode', () => {
    const byName = new Map(
      captureRegistrations('full').map((tool) => [tool.name, tool] as const)
    )
    for (const [tool, entry] of Object.entries(MCP_TOOL_POLICY)) {
      const recorded = byName.get(tool)
      expect(recorded, `${tool} is not registered`).toBeDefined()
      expect(recorded?.readOnlyHint, `${tool} access drift`).toBe(
        entry.access === 'read'
      )
    }
  })

  it('grants every reduced-profile write tool a policy entry', () => {
    const names = captureRegistrations('orchestrator')
    for (const recorded of names) {
      if (recorded.readOnlyHint !== false) continue
      const entry = MCP_TOOL_POLICY[recorded.name]
      expect(entry, `${recorded.name} lacks a policy entry`).toBeDefined()
      expect(entry.access).toBe('write')
    }
  })
})
