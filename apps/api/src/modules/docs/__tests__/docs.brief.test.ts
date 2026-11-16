import { beforeEach, expect, it, vi } from 'vitest'
import { DOCS_MESSAGES } from '@876/projects/contracts'

const mocks = vi.hoisted(() => ({
  findFirst: vi.fn(),
  owners: vi.fn(),
  feature: vi.fn(),
  resolveForProject: vi.fn(),
  resolveOrganizationId: vi.fn(),
}))
vi.mock('../../../db/index.js', () => ({
  prisma: { docsProjectConfig: { findFirst: mocks.findFirst } },
}))
vi.mock('../../preferences/index.js', () => ({
  resolveForProject: mocks.resolveForProject,
}))
vi.mock('../../tenants/index.js', () => ({
  resolveOrganizationId: mocks.resolveOrganizationId,
}))
vi.mock('../docs.requirements.repository.js', () => ({
  ownersForPaths: mocks.owners,
  runIsFeature: mocks.feature,
}))
const {
  BRIEF_DOCS_MAX_LINES,
  briefDocsRequirements,
  formatBriefDocs,
  scopeLiteralPrefix,
} = await import('../docs.brief.js')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.findFirst.mockResolvedValue(null)
  mocks.owners.mockResolvedValue([])
  mocks.feature.mockResolvedValue(false)
  mocks.resolveOrganizationId.mockResolvedValue('org_1')
  mocks.resolveForProject.mockResolvedValue([])
})

it('reduces globs and directories to their literal prefix', () => {
  expect(scopeLiteralPrefix('sdk/src/resources/**')).toBe('sdk/src/resources')
  expect(scopeLiteralPrefix('./apps/api/src/*.ts')).toBe('apps/api/src')
  expect(scopeLiteralPrefix('apps/api/prisma/schema/')).toBe(
    'apps/api/prisma/schema'
  )
  expect(scopeLiteralPrefix('src/app/page.tsx')).toBe('src/app/page.tsx')
  expect(scopeLiteralPrefix('**/*.ts')).toBe('')
})

it('has nothing to predict without scope paths and renders the none message', async () => {
  const docs = await briefDocsRequirements('t', 'p', 'r', [])
  expect(docs).toEqual({ requirements: [], omitted: 0 })
  expect(mocks.findFirst).not.toHaveBeenCalled()
  expect(formatBriefDocs(docs)).toBe(DOCS_MESSAGES.briefNone)
})

it('renders the heading, one line per requirement, and the footer', () => {
  const text = formatBriefDocs({
    requirements: [
      {
        tier: 'contract',
        label: 'HTTP route',
        suggestedUnitKey: 'endpoint:apps/api/users',
        requires: 'Document\nthe route.',
        paths: ['apps/api/routes/users.ts'],
      },
    ],
    omitted: 3,
  })
  const lines = text.split('\n')
  expect(lines[0]).toBe(`## ${DOCS_MESSAGES.briefHeading}`)
  expect(text).toContain(
    '- [contract] HTTP route → endpoint:apps/api/users: Document the route.'
  )
  expect(text).toContain('- … and 3 more')
  expect(lines.at(-1)).toBe(DOCS_MESSAGES.briefFooter)
})

it('caps requirement lines and reports the remainder', async () => {
  const scope = Array.from(
    { length: 30 },
    (_, i) => `apps/api/src/routes/r${i}.routes.ts`
  )
  const docs = await briefDocsRequirements('t', 'p', 'r', scope)
  expect(docs.requirements.length).toBeLessThanOrEqual(BRIEF_DOCS_MAX_LINES)
  expect(docs.requirements.length + docs.omitted).toBeGreaterThan(0)
})

it('uses the effective docs.depth preference for the project', async () => {
  mocks.resolveForProject.mockResolvedValueOnce([
    { key: 'docs.depth', value: 'basic' },
  ])
  const basic = await briefDocsRequirements('t', 'p', 'r', [
    'src/app/customers/page.tsx',
    'src/server/routes/customers.ts',
  ])
  expect(basic.requirements).toEqual([])

  mocks.resolveForProject.mockResolvedValueOnce([
    { key: 'docs.depth', value: 'extensive' },
  ])
  const extensive = await briefDocsRequirements('t', 'p', 'r', [
    'src/app/customers/page.tsx',
  ])
  expect(extensive.requirements.map((r) => r.suggestedUnitKey)).toContain(
    'ui-surface:./customers'
  )
})
