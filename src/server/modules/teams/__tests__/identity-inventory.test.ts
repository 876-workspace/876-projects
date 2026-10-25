import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  isIdentityField,
  parseSchemaModels,
  tenantScope,
} from '../identity-inventory.js'
const schemaRoot = join(import.meta.dirname, '../../../../../prisma/schema')
const sources = readdirSync(schemaRoot)
  .filter((file) => file.endsWith('.prisma'))
  .map((file) => readFileSync(join(schemaRoot, file), 'utf8'))
const models = parseSchemaModels(sources)
describe('identity inventory against the real Projects schema', () => {
  it('covers every mapped User and external Membership reference', () => {
    const references = models.flatMap((model) =>
      model.fields
        .filter(
          (field) =>
            /(^|_)user_id$|(^|_)membership_id$/.test(field.column) &&
            field.name !== 'teamMembershipId'
        )
        .map((field) => ({ model: model.name, field }))
    )
    expect(references.length).toBeGreaterThan(40)
    for (const { field } of references)
      expect(isIdentityField(field.name), field.name).toBe(true)
  })
  it('scopes legacy ProjectMember rows through their Project instead of scanning other organizations', () => {
    expect(
      tenantScope(
        models.find((m) => m.name === 'ProjectMember')!,
        models
      )
    ).toEqual({
      joins: 'JOIN "projects_projects" s1 ON s0."project_id" = s1."id"',
      where: 's1."tenant_id" = $1',
    })
  })
  it('includes historical actors and leaves global guidance references explicitly unscoped', () => {
    expect(isIdentityField('actorUserId')).toBe(true)
    expect(isIdentityField('createdBy')).toBe(true)
    expect(isIdentityField('ownerId')).toBe(true)
    expect(isIdentityField('actorId')).toBe(true)
    expect(isIdentityField('createdByExecutionId')).toBe(false)
    expect(
      tenantScope(
        models.find((m) => m.name === 'GuidanceAudit')!,
        models
      )
    ).toBe(null)
  })
})
