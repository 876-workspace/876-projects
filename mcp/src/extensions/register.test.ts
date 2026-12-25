import { describe, expect, it, vi } from 'vitest'
import { registerExtensionToolPacks } from './register.js'

const server = { registerTool: vi.fn() } as never
const client = {} as never
const config = {} as never

describe('MCP extension tool packs', () => {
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
