import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockIssue } from '../handlers.test-fixtures.js'
import { connectedGateway, textOf } from './test-support.js'

const field = {
  object: 'projects.custom-field' as const,
  id: 'cf_1',
  tenantId: 'tnt_1',
  key: 'risk',
  label: 'Risk',
  fieldType: 'select',
  options: [{ key: 'high', label: 'High' }],
  required: false,
  description: null,
  position: 0,
  typeIds: [],
  archivedAt: null,
  createdAt: 1,
  updatedAt: 1,
}
const fields = {
  key: field.key,
  label: field.label,
  fieldType: field.fieldType,
  options: field.options,
}
let close: (() => Promise<void>) | undefined
afterEach(async () => {
  await close?.()
  close = undefined
})

async function setup(overrides: Parameters<typeof connectedGateway>[0] = {}) {
  const g = await connectedGateway(overrides)
  close = g.close
  const payload = { data: field, error: null }
  const list = vi.spyOn(g.operator.customFields, 'list').mockResolvedValue({
    data: {
      object: 'list',
      data: [field, { ...field, id: 'old', archivedAt: 2 }],
      has_more: false,
      total_count: 2,
      url: '/custom-fields',
    },
    error: null,
  })
  const create = vi
    .spyOn(g.operator.customFields, 'create')
    .mockResolvedValue(payload)
  const update = vi
    .spyOn(g.operator.customFields, 'update')
    .mockResolvedValue(payload)
  const remove = vi.spyOn(g.operator.customFields, 'delete').mockResolvedValue({
    data: { object: 'projects.custom-field', id: field.id, deleted: true },
    error: null,
  })
  return { ...g, list, create, update, remove }
}

function write(
  g: Awaited<ReturnType<typeof setup>>,
  action: 'create' | 'update' | 'delete',
  input: Record<string, unknown> = {},
  flags: { confirm?: boolean; dryRun?: boolean } = {}
) {
  return g.client.callTool({
    name: 'projects_write',
    arguments: {
      resource: 'custom_field',
      action,
      items: [{ ...(action === 'create' ? {} : { ref: field.id }), input }],
      ...flags,
    },
  })
}

describe('custom field definitions and Issue values', () => {
  it('lists only active workspace Issue definitions and includes the field ID', async () => {
    const g = await setup({ permissions: ['settings.view'] })
    const result = await g.client.callTool({
      name: 'projects_read',
      arguments: { resource: 'custom_field', action: 'list', view: 'detail' },
    })
    expect(g.list).toHaveBeenCalledExactlyOnceWith('org_test_123')
    expect(result.structuredContent).toMatchObject({ customFields: [field] })
    expect(textOf(result, 1)).not.toContain('old')
  })

  it('validates select options and rejects empty edits without mutation', async () => {
    const g = await setup({ permissions: ['settings.edit'] })
    expect((await write(g, 'create', { ...fields, options: [] })).isError).toBe(
      true
    )
    expect(
      (
        await write(g, 'create', {
          ...fields,
          options: [...field.options, ...field.options],
        })
      ).isError
    ).toBe(true)
    expect((await write(g, 'update')).isError).toBe(true)
    expect(g.create).not.toHaveBeenCalled()
    expect(g.update).not.toHaveBeenCalled()

    expect((await write(g, 'create', fields)).isError).not.toBe(true)
    expect(
      (await write(g, 'update', { required: false, description: null })).isError
    ).not.toBe(true)
    expect(g.create).toHaveBeenCalledExactlyOnceWith('org_test_123', fields)
    expect(g.update).toHaveBeenCalledExactlyOnceWith('org_test_123', field.id, {
      required: false,
      description: null,
    })
  })

  it('requires explicit confirmation to archive and keeps dry-run non-mutating', async () => {
    const g = await setup()
    expect(textOf(await write(g, 'delete'))).toContain('confirm')
    expect(
      (await write(g, 'delete', {}, { confirm: true, dryRun: true })).isError
    ).not.toBe(true)
    expect(g.remove).not.toHaveBeenCalled()
    const result = await write(g, 'delete', {}, { confirm: true })
    expect(result.structuredContent).toMatchObject({
      archived: { id: field.id, deleted: true },
    })
    expect(g.remove).toHaveBeenCalledExactlyOnceWith('org_test_123', field.id)
  })

  it('does not allow a settings viewer or delegated orchestrator to write definitions', async () => {
    const g = await setup({ permissions: ['settings.view'] })
    expect((await write(g, 'create', fields)).isError).toBe(true)
    expect(g.create).not.toHaveBeenCalled()
    g.config.permissions = ['settings.edit']
    g.config.principal = {
      role: 'orchestrator',
      capabilities: ['policy.manage'],
      grant: {
        executionId: 'exec_1',
        projectId: 'proj_1',
        runId: 'run_1',
        issueIds: [],
      },
      expiresAt: 2_000_000_000,
    }
    expect((await write(g, 'update', { label: 'Priority Risk' })).isError).toBe(
      true
    )
    expect(g.update).not.toHaveBeenCalled()
  })

  it('sets and clears values through the existing guarded Issue update, not the settings API', async () => {
    const g = await setup()
    vi.spyOn(g.operator.issues, 'retrieve').mockResolvedValue({
      data: mockIssue,
      error: null,
    })
    const updateIssue = vi
      .spyOn(g.operator.issues, 'update')
      .mockResolvedValue({ data: mockIssue, error: null })
    const customFields = [
      { fieldId: field.id, value: 'high' },
      { fieldId: 'cf_other', value: null },
    ]
    const result = await g.client.callTool({
      name: 'projects_write',
      arguments: {
        resource: 'issue',
        action: 'update',
        items: [{ ref: 'CONSOLE-12', input: { customFields } }],
      },
    })
    expect(result.isError).not.toBe(true)
    expect(updateIssue).toHaveBeenCalledExactlyOnceWith(
      'org_test_123',
      'CONSOLE-12',
      { customFields }
    )
    expect(g.update).not.toHaveBeenCalled()
  })
})
