import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = join(import.meta.dirname, '../../../..')
const read = (path: string) => readFileSync(join(root, path), 'utf8')

/** Every place that writes a Verification, and where its subject type comes from. */
function writtenSubjectTypes() {
  const values = new Set<string>()
  // The column default.
  const model = read('prisma/schema/delivery.prisma')
  const defaultType =
    /model Verification \{[\s\S]*?subjectType\s+String\s+@default\("(\w+)"\)/.exec(
      model
    )?.[1]
  if (defaultType) values.add(defaultType)
  // The guidance standards check names its own type.
  for (const match of read(
    'src/modules/guidance/guidance.repository.ts'
  ).matchAll(/verification\.create\(\{[\s\S]*?subjectType: '(\w+)'/g))
    values.add(match[1]!)
  // Knowledge checks name a statement or example (delivery.repository createCheck).
  const createCheck = /subjectType\?: ([^\n]+)/.exec(
    read('src/modules/delivery/delivery.repository.ts')
  )?.[1]
  for (const match of createCheck?.matchAll(/'(\w+)'/g) ?? [])
    values.add(match[1]!)
  return values
}

describe('projects_verifications_subject_type_check', () => {
  it('allows every subject type the code writes', () => {
    const sql = read(
      'prisma/migrations/20261125120000_knowledge_state_checks/migration.sql'
    )
    const allowed = new Set(
      [
        ...(
          /projects_verifications_subject_type_check"\s+CHECK \("subject_type" IN \(([^)]*)\)/.exec(
            sql
          )?.[1] ?? ''
        ).matchAll(/'(\w+)'/g),
      ].map((match) => match[1])
    )
    const written = writtenSubjectTypes()
    expect([...written].sort()).toEqual(
      expect.arrayContaining(['example', 'repository', 'run', 'statement'])
    )
    for (const type of written) expect(allowed.has(type)).toBe(true)
  })
})
