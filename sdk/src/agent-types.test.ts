import { describe, expect, it } from 'vitest'

import { executionFunctionRoleToAuthority } from './agent-authority.js'
import {
  AGENT_TYPE_KEYS,
  AGENT_TYPES,
  agentTypeForBriefKind,
  agentTypeRoute,
  agentTypesPreferenceSchema,
  describeAgentType,
  resolveAgentType,
} from './agent-types.js'

describe('agent type definitions', () => {
  it.each([
    [
      'orchestrator',
      'Orchestrator',
      true,
      'all',
      false,
      'none',
      'orchestrator',
    ],
    ['implementer', 'Implementer', false, 'all', true, 'caller', 'worker'],
    ['reviewer', 'Reviewer', false, 'none', false, 'caller', 'worker'],
    ['verifier', 'Verifier', false, 'none', true, 'caller', 'worker'],
    ['researcher', 'Researcher', false, 'none', false, 'caller', 'worker'],
    ['planner', 'Planner', false, 'plans', false, 'caller', 'worker'],
    ['documenter', 'Writer', false, 'docs', false, 'caller', 'worker'],
  ] as const)(
    '%s is shown as %s with its rights',
    (key, name, commits, edits, needsPackages, parent, authority) => {
      expect(AGENT_TYPES[key]).toMatchObject({
        key,
        base: key,
        name,
        commits,
        edits,
        needsPackages,
        parent,
        authority,
      })
      expect(executionFunctionRoleToAuthority(key)).toBe(authority)
    }
  )

  it('lists every key once', () => {
    expect(Object.keys(AGENT_TYPES)).toEqual([...AGENT_TYPE_KEYS])
  })

  it('reads writer as documenter and refuses an unknown type with the list', () => {
    expect(resolveAgentType('Writer')).toEqual({ type: AGENT_TYPES.documenter })
    expect(resolveAgentType('tester')).toEqual({
      error:
        'Unknown agent type "tester". Types: orchestrator, implementer, reviewer, verifier, researcher, planner, documenter, writer.',
    })
  })

  it('picks a type from the Brief kind, else an implementer', () => {
    expect(agentTypeForBriefKind('review')).toBe('reviewer')
    expect(agentTypeForBriefKind('research')).toBe('researcher')
    expect(agentTypeForBriefKind('verification')).toBe('verifier')
    expect(agentTypeForBriefKind('documentation')).toBe('documenter')
    expect(agentTypeForBriefKind('plan')).toBe('planner')
    expect(agentTypeForBriefKind('implementation')).toBe('implementer')
    expect(agentTypeForBriefKind(null)).toBe('implementer')
  })

  it('adds the changes of a built-in type without changing its rights', () => {
    const resolved = resolveAgentType('reviewer', {
      types: {
        reviewer: {
          instructions: 'Check the tests too.',
          route: 'codex:gpt-6',
          needsPackages: true,
        },
      },
    })
    expect(resolved).toEqual({
      type: {
        ...AGENT_TYPES.reviewer,
        needsPackages: true,
        extraInstructions: 'Check the tests too.',
        route: 'codex:gpt-6',
      },
    })
  })

  it('builds a custom type from its base and narrows it', () => {
    const resolved = resolveAgentType('release-lead', {
      custom: [
        {
          key: 'release-lead',
          name: 'Release lead',
          base: 'orchestrator',
          commits: false,
          edits: 'none',
        },
      ],
    })
    if (!('type' in resolved)) throw new Error(resolved.error)
    expect(resolved.type).toMatchObject({
      key: 'release-lead',
      base: 'orchestrator',
      name: 'Release lead',
      commits: false,
      edits: 'none',
      authority: 'orchestrator',
      parent: 'none',
    })
    expect(resolved.type.instructions.join(' ')).not.toContain('You may commit')
    expect(describeAgentType(resolved.type)).toBe(
      'does not commit, does not edit files'
    )
  })

  it.each([
    [
      { key: 'pusher', name: 'Pusher', base: 'reviewer', commits: true },
      'Reviewer may not commit',
    ],
    [
      { key: 'editor', name: 'Editor', base: 'reviewer', edits: 'all' },
      'Editor may not edit more than Reviewer',
    ],
    [
      { key: 'coder', name: 'Coder', base: 'planner', edits: 'all' },
      'Coder may not edit more than Planner',
    ],
    [
      { key: 'writer', name: 'Writer two', base: 'documenter' },
      'no built-in type uses',
    ],
  ])('refuses a custom type that widens its base: %j', (custom, message) => {
    const parsed = agentTypesPreferenceSchema.safeParse({ custom: [custom] })
    expect(parsed.success).toBe(false)
    expect(JSON.stringify(parsed.error?.issues)).toContain(message)
  })

  it('refuses extra instructions over 2,000 characters', () => {
    expect(
      agentTypesPreferenceSchema.safeParse({
        types: { implementer: { instructions: 'x'.repeat(2001) } },
      }).success
    ).toBe(false)
  })

  it('reads a route as harness and model, or a model alone', () => {
    expect(agentTypeRoute('codex:gpt-6')).toEqual({
      harness: 'codex',
      model: 'gpt-6',
    })
    expect(agentTypeRoute('gpt-6')).toEqual({ model: 'gpt-6' })
  })
})
