import { describe, expect, it } from 'vitest'

import {
  createCustomModuleInputSchema,
  createCustomModuleLinkInputSchema,
  createCustomRecordInputSchema,
  listCustomRecordsQuerySchema,
  replaceCustomModuleStatusesInputSchema,
  updateCustomModuleInputSchema,
  updateCustomRecordInputSchema,
  updateDashboardWidgetInputSchema,
} from '@/types/custom-modules'

describe('custom module inputs', () => {
  it('rejects module keys outside kebab-case', () => {
    expect(
      createCustomModuleInputSchema.safeParse({
        scope: 'org',
        key: 'Risk Log',
        singularName: 'Risk',
        pluralName: 'Risks',
      }).success
    ).toBe(false)
  })

  it('requires at least one field on module updates', () => {
    expect(updateCustomModuleInputSchema.safeParse({}).success).toBe(false)
    expect(
      updateCustomModuleInputSchema.safeParse({ pluralName: 'Hazards' }).success
    ).toBe(true)
  })

  it('requires at least one status on replace', () => {
    expect(
      replaceCustomModuleStatusesInputSchema.safeParse({ statuses: [] }).success
    ).toBe(false)
    expect(
      replaceCustomModuleStatusesInputSchema.safeParse({
        statuses: [{ key: 'triage', label: 'Triage', category: 'open' }],
      }).success
    ).toBe(true)
  })

  it('rejects a record without a title', () => {
    expect(
      createCustomRecordInputSchema.safeParse({ title: '  ' }).success
    ).toBe(false)
  })

  it('requires at least one field on record updates', () => {
    expect(updateCustomRecordInputSchema.safeParse({}).success).toBe(false)
    expect(
      updateCustomRecordInputSchema.safeParse({ title: 'New title' }).success
    ).toBe(true)
  })

  it('rejects link relations outside kebab-case', () => {
    expect(
      createCustomModuleLinkInputSchema.safeParse({
        targetType: 'record',
        targetId: 'target_1',
        relation: 'Relates To',
      }).success
    ).toBe(false)
  })

  it('parses record list filters including field filters', () => {
    const parsed = listCustomRecordsQuerySchema.safeParse({
      limit: '25',
      status: 'triage',
      q: 'risk',
      fieldKey: 'severity',
      fieldValue: 'high',
    })
    expect(parsed.success).toBe(true)
    if (parsed.success) expect(parsed.data.limit).toBe(25)
  })

  it('rejects record limits outside range', () => {
    expect(
      listCustomRecordsQuerySchema.safeParse({ limit: '500' }).success
    ).toBe(false)
  })

  it('requires at least one field on widget updates', () => {
    expect(updateDashboardWidgetInputSchema.safeParse({}).success).toBe(false)
    expect(
      updateDashboardWidgetInputSchema.safeParse({ position: 2 }).success
    ).toBe(true)
  })
})
