import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { config, createClient } from './handlers.test-fixtures.js'
import { registerSoftwareTools } from './software-tools.js'

describe('software relation tool input', () => {
  it('publishes the shared toProject description and forwards the target Project', async () => {
    const { client } = createClient()
    const tools = new Map<
      string,
      {
        inputSchema: z.ZodType
        handler: (args: never) => Promise<unknown>
      }
    >()
    registerSoftwareTools(
      {
        registerTool(
          name: string,
          definition: { inputSchema: z.ZodType },
          handler: (args: never) => Promise<unknown>
        ) {
          tools.set(name, { inputSchema: definition.inputSchema, handler })
        },
      } as never,
      client,
      config
    )
    const tool = tools.get('software_entity.update')!
    expect(JSON.stringify(z.toJSONSchema(tool.inputSchema))).toContain(
      'Project ID or key that owns the target entity, when it is not this Project. You must be able to read that Project.'
    )
    const upsert = vi.spyOn(client.software, 'upsert').mockResolvedValue({
      data: { id: 'swent_invoice' } as never,
      error: null,
    })
    const relate = vi
      .spyOn(client.software, 'relate')
      .mockResolvedValue({ data: { id: 'rel_billing' } as never, error: null })
    const args = tool.inputSchema.parse({
      projectId: 'prj_invoice',
      entity: { key: 'invoice', name: 'Invoice', kind: 'feature' },
      relations: [
        { toProject: 'BILL', toEntityId: 'swent_billing', type: 'depends-on' },
      ],
    })
    const result = await tool.handler(args as never)
    expect(upsert).toHaveBeenCalledOnce()
    expect(relate).toHaveBeenCalledWith(
      config.organizationId,
      'prj_invoice',
      'swent_invoice',
      { toProject: 'BILL', toEntityId: 'swent_billing', type: 'depends-on' }
    )
    expect(result).not.toMatchObject({ isError: true })
  })
})
