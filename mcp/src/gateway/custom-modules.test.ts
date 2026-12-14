import { afterEach, expect, it, vi } from 'vitest'
import { connectedGateway } from './test-support.js'

const fields = [{ key: 'urgency', value: 'high' }]
const record = {
  object: 'projects.custom-record' as const,
  id: 'record-1',
  moduleId: 'module-1',
  moduleKey: 'incident',
  projectId: null,
  title: 'Incident',
  statusKey: 'open',
  fields: { urgency: 'high' },
  createdBy: null,
  updatedBy: null,
  createdAt: 1,
  updatedAt: 1,
}
const field = {
  object: 'projects.custom-module-field' as const,
  id: 'field-1',
  moduleId: record.moduleId,
  key: 'urgency',
  label: 'Urgency',
  fieldType: 'select',
  options: [{ key: 'high', label: 'High' }],
  required: true,
  position: 0,
  createdAt: 1,
  updatedAt: 1,
}
const moduleInput = {
  scope: 'org' as const,
  key: 'incident',
  singularName: 'Incident',
  pluralName: 'Incidents',
}
let close: (() => Promise<void>) | undefined
afterEach(async () => {
  await close?.()
  close = undefined
})

async function setup(overrides: Parameters<typeof connectedGateway>[0] = {}) {
  const g = await connectedGateway(overrides)
  close = g.close
  const sdk = g.operator.customModules
  const createModule = vi.spyOn(sdk, 'createModule').mockResolvedValue({
    data: {
      ...moduleInput,
      object: 'projects.custom-module',
      id: record.moduleId,
      projectId: null,
      version: 1,
      icon: null,
      restrictedToRoleKeys: [],
      createdAt: 1,
      updatedAt: 1,
    },
    error: null,
  })
  const createField = vi
    .spyOn(sdk, 'createField')
    .mockResolvedValue({ data: field, error: null })
  const listFields = vi.spyOn(sdk, 'listFields').mockResolvedValue({
    data: {
      object: 'list',
      data: [field],
      has_more: false,
      total_count: 1,
      url: '/fields',
    },
    error: null,
  })
  const create = vi
    .spyOn(sdk, 'createRecord')
    .mockResolvedValue({ data: record, error: null })
  const update = vi
    .spyOn(sdk, 'updateRecord')
    .mockResolvedValue({ data: record, error: null })
  const retrieve = vi
    .spyOn(sdk, 'retrieveRecord')
    .mockResolvedValue({ data: record, error: null })
  const write = (
    resource: string,
    action: string,
    input: Record<string, unknown>,
    ref?: string,
    dryRun = false
  ) =>
    g.client.callTool({
      name: 'projects_write',
      arguments: {
        resource,
        action,
        items: [{ input, ...(ref ? { ref } : {}) }],
        dryRun,
      },
    })
  return {
    ...g,
    createModule,
    createField,
    listFields,
    create,
    update,
    retrieve,
    write,
  }
}

it('creates workspace modules, typed field definitions and records through the owning SDK', async () => {
  const g = await setup({ permissions: ['projects.edit'] })
  expect(
    (await g.write('custom_module', 'create', moduleInput)).isError
  ).not.toBe(true)
  const fieldInput = {
    key: field.key,
    label: field.label,
    fieldType: field.fieldType,
    required: true,
    options: field.options,
  }
  expect(
    (
      await g.write('custom_module_field', 'create', {
        module: record.moduleId,
        ...fieldInput,
      })
    ).isError
  ).not.toBe(true)
  expect(
    (
      await g.write('custom_record', 'create', {
        module: record.moduleId,
        title: record.title,
        fields,
      })
    ).isError
  ).not.toBe(true)
  expect(g.createModule).toHaveBeenCalledExactlyOnceWith(
    'org_test_123',
    moduleInput
  )
  expect(g.createField).toHaveBeenCalledExactlyOnceWith(
    'org_test_123',
    record.moduleId,
    fieldInput
  )
  expect(g.create).toHaveBeenCalledExactlyOnceWith(
    'org_test_123',
    record.moduleId,
    { title: record.title, fields }
  )
})

it('reads detailed field values and changes only the specified values against the identified record', async () => {
  const g = await setup()
  const result = await g.client.callTool({
    name: 'projects_read',
    arguments: {
      resource: 'custom_record',
      action: 'get',
      refs: [record.id],
      view: 'detail',
      filter: { module: record.moduleId },
    },
  })
  expect(g.retrieve).toHaveBeenCalledExactlyOnceWith(
    'org_test_123',
    record.moduleId,
    record.id
  )
  expect(result.structuredContent).toMatchObject({
    record: { fields: record.fields },
  })
  const values = [
    { key: 'urgency', value: null },
    { key: 'enabled', value: false },
  ]
  const input = { module: record.moduleId, fields: values }
  expect(
    (await g.write('custom_record', 'update', input, record.id, true)).isError
  ).not.toBe(true)
  expect(g.update).not.toHaveBeenCalled()
  expect(
    (await g.write('custom_record', 'update', input, record.id)).isError
  ).not.toBe(true)
  expect(g.update).toHaveBeenCalledExactlyOnceWith(
    'org_test_123',
    record.moduleId,
    record.id,
    { fields: values }
  )
})

it('rejects invalid scope, empty edits and caller-supplied attribution', async () => {
  const g = await setup()
  expect(
    (
      await g.write('custom_module', 'create', {
        ...moduleInput,
        scope: 'project',
      })
    ).isError
  ).toBe(true)
  expect(
    (
      await g.write(
        'custom_record',
        'update',
        { module: record.moduleId },
        record.id
      )
    ).isError
  ).toBe(true)
  expect(
    (
      await g.write(
        'custom_record',
        'update',
        { module: record.moduleId, title: 'spoofed', updatedBy: 'other' },
        record.id
      )
    ).isError
  ).toBe(true)
  expect(g.createModule).not.toHaveBeenCalled()
  expect(g.update).not.toHaveBeenCalled()
})

it('does not let a view-only operator or a delegated execution write', async () => {
  const g = await setup({ permissions: ['projects.view'] })
  expect((await g.write('custom_module', 'create', moduleInput)).isError).toBe(
    true
  )
  g.config.permissions = ['projects.edit']
  g.config.principal = {
    role: 'orchestrator',
    capabilities: ['policy.manage'],
    grant: {
      executionId: 'exec_1',
      projectId: 'project-1',
      runId: 'run_1',
      issueIds: [],
    },
    expiresAt: 2_000_000_000,
  }
  expect((await g.write('custom_module', 'create', moduleInput)).isError).toBe(
    true
  )
  expect(g.createModule).not.toHaveBeenCalled()
})

it('lists typed field definitions for the selected module in detail view', async () => {
  const g = await setup()
  const result = await g.client.callTool({
    name: 'projects_read',
    arguments: {
      resource: 'custom_module_field',
      action: 'list',
      view: 'detail',
      filter: { module: record.moduleId },
    },
  })
  expect(g.listFields).toHaveBeenCalledExactlyOnceWith(
    'org_test_123',
    record.moduleId
  )
  expect(result.structuredContent).toMatchObject({ fields: [field] })
})
