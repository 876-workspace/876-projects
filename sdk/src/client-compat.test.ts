import { describe, expect, it } from 'vitest'

import {
  CLIENT_CONTRACT_HEADER,
  CLIENT_NAME_HEADER,
  MIN_SUPPORTED_CLIENT_CONTRACT,
  PROJECTS_CLIENT_CONTRACT,
  clientIdentityHeaders,
  evaluateClientCompatibility,
  parseClientContract,
  parseClientHeader,
} from './client-compat.js'

describe('client compatibility', () => {
  it('keeps the minimum within the current contract', () => {
    expect(MIN_SUPPORTED_CLIENT_CONTRACT).toBeLessThanOrEqual(
      PROJECTS_CLIENT_CONTRACT
    )
  })

  it('treats a missing contract as unidentified, not unsupported', () => {
    expect(evaluateClientCompatibility({ contract: null })).toEqual({
      status: 'unidentified',
    })
  })

  it('flags clients older than the supported range with an actionable message', () => {
    const result = evaluateClientCompatibility(
      { contract: 1, name: 'projects-mcp', revision: 'abc1234' },
      3
    )
    expect(result.status).toBe('unsupported')
    if (result.status !== 'unsupported') return
    expect(result.message).toContain(
      'This MCP build is older than the Projects API; rebuild or update.'
    )
    expect(result.message).toContain('abc1234')
    expect(result.message).toContain('minimum contract 3')
    expect(result.message).toContain('pnpm --dir <repo> agent-tools:build')
  })

  it('flags clients whose revision does not match a configured minimum revision', () => {
    const result = evaluateClientCompatibility(
      { contract: 1, name: 'mcp', revision: 'cec0cb44' },
      1,
      '3e53bacf'
    )
    expect(result.status).toBe('unsupported')
    if (result.status !== 'unsupported') return
    expect(result.message).toContain('cec0cb44')
    expect(result.message).toContain('3e53bacf')
  })

  it('supports the current and newer contracts', () => {
    expect(
      evaluateClientCompatibility({ contract: MIN_SUPPORTED_CLIENT_CONTRACT })
    ).toEqual({ status: 'supported' })
    expect(
      evaluateClientCompatibility({ contract: PROJECTS_CLIENT_CONTRACT + 5 })
    ).toEqual({ status: 'supported' })
  })

  it('parses only plain integer contracts', () => {
    expect(parseClientContract('2')).toBe(2)
    expect(parseClientContract(' 2 ')).toBe(2)
    expect(parseClientContract('2.5')).toBeNull()
    expect(parseClientContract('-1')).toBeNull()
    expect(parseClientContract('abc')).toBeNull()
    expect(parseClientContract(undefined)).toBeNull()
  })

  it('parses combined x-projects-client headers', () => {
    expect(parseClientHeader('mcp/0.1.0+cec0cb44')).toEqual({
      name: 'mcp',
      version: '0.1.0',
      revision: 'cec0cb44',
    })
    expect(parseClientHeader('projects-mcp')).toEqual({
      name: 'projects-mcp',
    })
  })

  it('builds identity headers', () => {
    expect(
      clientIdentityHeaders({
        name: 'projects-mcp',
        revision: 'r',
        contract: 1,
      })[CLIENT_CONTRACT_HEADER]
    ).toBe('1')
    expect(
      clientIdentityHeaders({
        name: 'mcp',
        version: '0.1.0',
        revision: 'abc1234',
        contract: 1,
      })[CLIENT_NAME_HEADER]
    ).toBe('mcp/0.1.0+abc1234')
  })
})
