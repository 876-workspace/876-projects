import { describe, expect, it, vi } from 'vitest'
import { mcpExtensions } from './manifest.js'
import { registerExtensionToolPacks } from './register.js'

const server = { registerTool: vi.fn() } as never
const client = {} as never
const config = {} as never

describe('MCP extension tool packs', () => {
  it('is empty in Community and registers nothing', () => {
    expect(mcpExtensions.toolPacks).toEqual([])
    expect(() =>
      registerExtensionToolPacks(server, client, config)
    ).not.toThrow()
  })
  it('passes the pack its server and context', () => {
    const register = vi.fn()
    registerExtensionToolPacks(server, client, config, {
      toolPacks: [{ id: 'fixture-pack', register }],
    })
    expect(register).toHaveBeenCalledOnce()
    expect(register.mock.calls[0]![0]).toBe(server)
    expect(register.mock.calls[0]![1]).toMatchObject({ client, config })
    expect(typeof register.mock.calls[0]![1].withToolErrorBoundary).toBe(
      'function'
    )
  })
  it('rejects malformed and duplicate ids', () => {
    const register = vi.fn()
    expect(() =>
      registerExtensionToolPacks(server, client, config, {
        toolPacks: [{ id: 'Bad Id', register }],
      })
    ).toThrow(/must match/)
    expect(() =>
      registerExtensionToolPacks(server, client, config, {
        toolPacks: [
          { id: 'dup-pack', register },
          { id: 'dup-pack', register },
        ],
      })
    ).toThrow(/duplicated/)
  })
})
