import { expect, it } from 'vitest'
import {
  boundedResumeSection,
  resumeDelta,
  resumeSection,
} from './development-resume.context.js'
import type { DevelopmentResumeSections } from '@876/projects/contracts'

it('respects encoded byte budgets without dropping an oversized entry silently', () => {
  const values = [
    { id: '1', body: 'é'.repeat(20) },
    { id: '2', body: 'huge'.repeat(10000) },
  ]
  const result = boundedResumeSection(
    values,
    100,
    values.length,
    (item) => item.id
  )
  expect(result).toMatchObject({
    count: 2,
    returned: 1,
    truncated: true,
    continuationCursor: '1',
  })
  expect(Buffer.byteLength(JSON.stringify(result.data))).toBeLessThanOrEqual(
    100
  )
})

it('returns only changed sections on a same-runtime delta and full context for another runtime', () => {
  const sections: DevelopmentResumeSections = {
    issue: resumeSection(null),
    plan: resumeSection(null),
    tasks: resumeSection(null),
    verification: resumeSection(null),
    latestReport: resumeSection(null),
    comments: resumeSection([]),
    attachments: resumeSection([]),
    discussions: resumeSection([]),
    dependencies: resumeSection([]),
  }
  const first = resumeDelta(sections, 'session:execution')
  const changed = {
    ...sections,
    comments: resumeSection([
      { id: 'c1', body: 'new requirement', updatedAt: 2 },
    ]),
  }
  const next = resumeDelta(changed, 'session:execution', first.contextVersion)
  expect(Object.keys(next.implementationContext)).toEqual(['comments'])
  expect(next.unchanged).toContain('plan')
  expect(resumeDelta(changed, 'new-runtime', first.contextVersion).delta).toBe(
    false
  )
  expect(resumeDelta(changed, 'session:execution', 'invalid').delta).toBe(false)
})
