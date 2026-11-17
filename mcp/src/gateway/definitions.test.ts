import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'

import { connectedGateway, sortKeys } from './test-support.js'

type ToolsJsonEntry = {
  name: string
  title: string
  description: string
  annotations: Record<string, unknown>
  inputSchema: Record<string, unknown>
}

const toolsJson = JSON.parse(
  readFileSync(
    fileURLToPath(
      new URL(
        '../../../plans/mcp-tool-surface/guidance/tools.json',
        import.meta.url
      )
    ),
    'utf8'
  )
) as ToolsJsonEntry[]

const GATEWAY = [
  'projects_context',
  'projects_read',
  'projects_write',
  'projects_describe',
  'projects_workflow',
  'projects_session',
] as const

let close: (() => Promise<void>) | undefined
afterEach(async () => {
  await close?.()
  close = undefined
})

describe('gateway tool definitions', () => {
  it.each(GATEWAY)(
    '%s is emitted exactly as guidance/tools.json',
    async (name) => {
      const gateway = await connectedGateway()
      close = gateway.close
      const { tools } = await gateway.client.listTools()
      const emitted = tools.find((tool) => tool.name === name)
      const expected = toolsJson.find((tool) => tool.name === name)!
      expect(emitted).toBeDefined()
      expect(sortKeys(emitted!.inputSchema)).toEqual(
        sortKeys(expected.inputSchema)
      )
      expect(emitted!.title).toBe(expected.title)
      expect(emitted!.annotations).toEqual(expected.annotations)
      expect(emitted!.annotations?.title).toBe(expected.title)
      expect(emitted!.description).toBe(expected.description)
      expect(emitted).not.toHaveProperty('outputSchema')
      expect(JSON.stringify(emitted!.inputSchema)).not.toContain('$schema')
    }
  )

  it('keeps the property order of tools.json so previews show the operation first', async () => {
    const gateway = await connectedGateway()
    close = gateway.close
    const { tools } = await gateway.client.listTools()
    for (const name of GATEWAY) {
      const emitted = tools.find((tool) => tool.name === name)!
      const expected = toolsJson.find((tool) => tool.name === name)!
      expect(
        Object.keys((emitted.inputSchema as { properties: object }).properties)
      ).toEqual(
        Object.keys((expected.inputSchema as { properties: object }).properties)
      )
    }
  })
})
