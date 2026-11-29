import { describe, expect, it } from 'vitest'

import {
  AGENT_CAPABILITIES,
  ROLE_CAPABILITIES,
} from '@876/projects/agent-authority'

import { resourceBoundDimensions } from './authorization.js'
import { config, createClient } from './handlers.test-fixtures.js'
import { buildProjectsMcpServerWithRegistry } from './server.js'
import { MCP_TOOL_POLICY } from './tool-policy.js'

/** Every operation the server registers, by id. */
function registrations() {
  const { registry } = buildProjectsMcpServerWithRegistry(
    config,
    createClient().client
  )
  return new Map(registry.list().map((op) => [op.registeredName, op] as const))
}

const workerHeld = (capability: (typeof AGENT_CAPABILITIES)[number]) =>
  (ROLE_CAPABILITIES.worker as readonly string[]).includes(capability)

describe('MCP_TOOL_POLICY structure', () => {
  it('declares access and capability for every entry', () => {
    const entries = Object.entries(MCP_TOOL_POLICY)
    expect(entries.length).toBeGreaterThan(0)
    for (const [tool, entry] of entries) {
      expect(['read', 'write']).toContain(entry.access)
      expect(AGENT_CAPABILITIES as readonly string[]).toContain(
        entry.capability
      )
      expect(Object.keys(entry)).not.toContain('profiles')
      if (entry.access === 'read') {
        expect(entry.unscoped, tool).toBeUndefined()
      }
    }
  })

  it('never declares both a resource strategy and an unscoped reason', () => {
    for (const [tool, entry] of Object.entries(MCP_TOOL_POLICY)) {
      expect(
        (entry.resource ?? '').length > 0 && (entry.unscoped ?? '').length > 0,
        `${tool} declares both resource and unscoped`
      ).toBe(false)
    }
  })

  it('keeps every write inside the orchestrator capabilities', () => {
    for (const [tool, entry] of Object.entries(MCP_TOOL_POLICY)) {
      if (entry.access !== 'write') continue
      expect(ROLE_CAPABILITIES.orchestrator, tool).toContain(entry.capability)
    }
  })

  it('binds writes that use a worker-held capability to a grant-backed target', () => {
    for (const [tool, entry] of Object.entries(MCP_TOOL_POLICY)) {
      if (entry.access !== 'write' || !workerHeld(entry.capability)) continue
      if (entry.unscoped) continue
      // Read-class capabilities only join or probe records (docs.check,
      // access_request.create); the resource strategy above covers them.
      if (entry.capability.endsWith('.read')) continue
      expect(
        resourceBoundDimensions(entry.capability).length,
        `${tool} uses a worker-held but unbound capability`
      ).toBeGreaterThan(0)
    }
  })

  it('reserves execution creation and canonical knowledge for the orchestrator', () => {
    for (const [tool, capability] of [
      ['execution.create', 'execution.create'],
      ['software_entity.update', 'software.manage'],
      ['software.structural_seed', 'software.manage'],
    ] as const) {
      expect(MCP_TOOL_POLICY[tool]?.capability).toBe(capability)
      expect(workerHeld(capability), tool).toBe(false)
    }
  })
})

describe('policy and registration consistency', () => {
  it('registers child sessions, reports and on-demand guidance', () => {
    const tools = [...registrations().keys()]
    for (const name of [
      'session.start',
      'session.end',
      'execution.report',
      'execution_report.list',
      'execution_report.get',
      'guidance.get',
      'context.guidance',
    ])
      expect(tools).toContain(name)
    expect(MCP_TOOL_POLICY['execution.report']?.capability).toBe(
      'execution.self.write'
    )
  })

  it('registers every policy operation', () => {
    const registered = registrations()
    for (const tool of Object.keys(MCP_TOOL_POLICY)) {
      expect(registered.has(tool), `${tool} is missing a registration`).toBe(
        true
      )
    }
  })

  it('agrees with registration annotations on access mode', () => {
    const registered = registrations()
    for (const [tool, entry] of Object.entries(MCP_TOOL_POLICY)) {
      const operation = registered.get(tool)
      expect(operation, `${tool} is not registered`).toBeDefined()
      expect(operation?.annotations?.readOnlyHint, `${tool} access drift`).toBe(
        entry.access === 'read'
      )
    }
  })
})
