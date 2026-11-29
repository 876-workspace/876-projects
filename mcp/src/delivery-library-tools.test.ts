import { describe, expect, it, vi } from 'vitest'
import { deliveryLibraryToolPack } from './delivery-library-tools.js'

type ToolHandler = (args: unknown) => Promise<{
  content: Array<{ type: string; text: string }>
  structuredContent?: Record<string, unknown>
  isError?: boolean
}>

function setupPack() {
  const handlers = new Map<string, ToolHandler>()
  const server = {
    registerTool: vi.fn((name: string, _meta: unknown, handler: ToolHandler) => {
      handlers.set(name, handler)
    }),
  }
  const deliveryLibrary = {
    getCatalog: vi.fn(),
    listResources: vi.fn(),
    getProjectPins: vi.fn(),
    listSelections: vi.fn(),
    previewSelection: vi.fn(),
    generateDiscovery: vi.fn(),
    syncLibrary: vi.fn(),
    generateSelection: vi.fn(),
  }
  const client = { deliveryLibrary }
  const config = { organizationId: 'org_1' }
  deliveryLibraryToolPack.register(server as never, {
    client: client as never,
    config: config as never,
    withToolErrorBoundary: ((fn: ToolHandler) => fn) as never,
  })
  return { handlers, deliveryLibrary }
}

describe('deliveryLibraryToolPack', () => {
  it('registers all Delivery Library tools and forwards organization-scoped calls', async () => {
    const { handlers, deliveryLibrary } = setupPack()
    expect([...handlers.keys()].sort()).toEqual([
      'delivery_library.generate_discovery',
      'delivery_library.generate_selection',
      'delivery_library.get_catalog',
      'delivery_library.get_project_pins',
      'delivery_library.list_resources',
      'delivery_library.list_selections',
      'delivery_library.preview_selection',
      'delivery_library.sync',
    ])

    deliveryLibrary.getCatalog.mockResolvedValue({
      data: {
        object: 'projects.delivery-library.catalog',
        offerings: [{ id: 'off_1' }],
        sharedCapabilities: [],
      },
      error: null,
    })

    const res = await handlers.get('delivery_library.get_catalog')!({
      status: 'active',
    })
    expect(deliveryLibrary.getCatalog).toHaveBeenCalledWith('org_1', {
      status: 'active',
    })
    expect(res.isError).toBeUndefined()
    expect(res.content[0]!.text).toContain('1 offering(s)')
  })

  it('surfaces denied access and billing capability errors as MCP tool errors', async () => {
    const { handlers, deliveryLibrary } = setupPack()

    deliveryLibrary.getCatalog.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/module-disabled',
        message: 'Delivery Library is not enabled for this organization.',
      },
    })
    const disabled = await handlers.get('delivery_library.get_catalog')!({})
    expect(disabled.isError).toBe(true)
    expect(disabled.content[0]!.text).toContain('projects/module-disabled')

    deliveryLibrary.syncLibrary.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/forbidden',
        message: 'Insufficient scope for delivery-library operation.',
      },
    })
    const forbidden = await handlers.get('delivery_library.sync')!({
      dryRun: true,
    })
    expect(forbidden.isError).toBe(true)
    expect(forbidden.content[0]!.text).toContain('projects/forbidden')

    deliveryLibrary.previewSelection.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/billing-unavailable',
        message: 'The billing service is currently unavailable.',
      },
    })
    const billing = await handlers.get('delivery_library.preview_selection')!({
      selectionId: 'esl_1',
    })
    expect(billing.isError).toBe(true)
    expect(billing.content[0]!.text).toContain('projects/billing-unavailable')
  })

  it('rejects malformed arguments before calling the SDK', async () => {
    const { handlers, deliveryLibrary } = setupPack()
    const bad = await handlers.get('delivery_library.list_resources')!({
      commitShaPin: 'not-a-sha!',
    })
    expect(bad.isError).toBe(true)
    expect(bad.content[0]!.text).toContain('Invalid arguments')
    expect(deliveryLibrary.listResources).not.toHaveBeenCalled()
  })

  it('binds selection generation to the configured organization', async () => {
    const { handlers, deliveryLibrary } = setupPack()
    const generation = {
      selection: { id: 'esl_1' }, mode: 'initial', alreadyGenerated: false,
      counts: { goals: 1, issues: 2, acceptanceCriteria: 2, resourcePins: 1 },
    }
    deliveryLibrary.generateSelection.mockResolvedValue({ data: generation, error: null })
    const generate = handlers.get('delivery_library.generate_selection')!

    expect((await generate({ selectionId: 'esl_1', organizationId: 'org_other' })).isError).toBe(true)
    expect(deliveryLibrary.generateSelection).not.toHaveBeenCalled()
    const response = await generate({ selectionId: 'esl_1', projectId: 'prj_1' })
    expect(deliveryLibrary.generateSelection).toHaveBeenCalledWith('org_1', 'esl_1', { projectId: 'prj_1' })
    expect(response.structuredContent).toEqual({ generation })
  })
})
