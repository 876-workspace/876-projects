import { describe, expect, it, vi } from 'vitest'
import { mcpExtensions } from './manifest.js'
import { registerExtensionToolPacks } from './register.js'

const server = { registerTool: vi.fn() } as never
const client = {} as never
const config = {} as never

describe('MCP extension tool packs', () => {
  it('registers the built-in Customers tools with no distribution manifest', () => {
    expect(mcpExtensions.toolPacks).toEqual([])
    registerExtensionToolPacks(server, client, config)
    expect(server).toMatchObject({ registerTool: expect.any(Function) })
    expect(
      (server as { registerTool: ReturnType<typeof vi.fn> }).registerTool
    ).toHaveBeenCalledWith(
      'client_request.get_triage_context',
      expect.any(Object),
      expect.any(Function)
    )
    expect(
      (server as { registerTool: ReturnType<typeof vi.fn> }).registerTool
    ).toHaveBeenCalledWith(
      'document_register.list',
      expect.any(Object),
      expect.any(Function)
    )
    expect(
      (server as { registerTool: ReturnType<typeof vi.fn> }).registerTool
    ).toHaveBeenCalledWith(
      'delivery_library.get_catalog',
      expect.any(Object),
      expect.any(Function)
    )
    expect(
      (server as { registerTool: ReturnType<typeof vi.fn> }).registerTool
    ).toHaveBeenCalledWith(
      'delivery_library.generate_selection',
      expect.any(Object),
      expect.any(Function)
    )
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
