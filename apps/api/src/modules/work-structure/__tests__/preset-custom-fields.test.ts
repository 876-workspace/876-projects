import { describe, expect, it, vi } from 'vitest'

import { seedPresetCustomFields } from '../preset-custom-fields.repository.js'
import { getWorkStructurePreset } from '../presets.js'

function harness(bugType: { id: string } | null) {
  const findFirst = vi.fn(async () => bugType)
  const createMany = vi.fn(async () => ({ count: 1 }))
  const attach = vi.fn(async () => ({}))
  const tx = {
    workItemType: { findFirst },
    customField: { createMany },
    customFieldOnType: { create: attach },
  } as unknown as Parameters<typeof seedPresetCustomFields>[0]
  return { tx, findFirst, createMany, attach }
}

describe('preset custom-field provisioning', () => {
  it('seeds optional Bug-only triage fields without overwriting workspace edits', async () => {
    const { tx, findFirst, createMany, attach } = harness({ id: 'wit_bug' })
    const preset = getWorkStructurePreset('software-development')!

    await seedPresetCustomFields(tx, 'tenant_a', preset.customFields, 100n)

    expect(findFirst).toHaveBeenCalledWith({
      where: { tenantId: 'tenant_a', key: 'bug', archivedAt: null },
      select: { id: true },
    })
    expect(createMany).toHaveBeenCalledTimes(2)
    expect(attach).toHaveBeenCalledTimes(2)
    for (const [key, option] of [
      ['bug-severity', 'critical'],
      ['bug-classification', 'functional'],
    ]) {
      expect(createMany).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tenantId: 'tenant_a',
          key,
          fieldType: 'select',
          options: expect.arrayContaining([
            expect.objectContaining({ key: option }),
          ]),
          required: false,
        }),
        skipDuplicates: true,
      })
    }
  })

  it('keeps existing keys and only attaches fields created in this transaction', async () => {
    const { tx, createMany, attach } = harness({ id: 'wit_bug' })
    createMany.mockResolvedValueOnce({ count: 0 })
    await seedPresetCustomFields(
      tx,
      'tenant_a',
      getWorkStructurePreset('software-development')!.customFields,
      100n
    )
    expect(attach).toHaveBeenCalledExactlyOnceWith({
      data: {
        tenantId: 'tenant_a',
        fieldId: expect.stringMatching(/^cf_/),
        typeId: 'wit_bug',
      },
    })
  })

  it('never uses an organization-wide fallback when the scoped Bug type is missing', async () => {
    const { tx, createMany } = harness(null)
    await seedPresetCustomFields(
      tx,
      'tenant_a',
      getWorkStructurePreset('software-development')!.customFields,
      100n
    )
    expect(createMany).not.toHaveBeenCalled()
  })

  it.each(['general', 'business-operations'])(
    'does not add Bug fields to the %s preset',
    async (key) => {
      const { tx, findFirst, createMany } = harness(null)
      await seedPresetCustomFields(
        tx,
        'tenant_a',
        getWorkStructurePreset(key)!.customFields,
        100n
      )
      expect(findFirst).not.toHaveBeenCalled()
      expect(createMany).not.toHaveBeenCalled()
    }
  )
})
