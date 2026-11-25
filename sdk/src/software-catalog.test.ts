import { describe, expect, it } from 'vitest'

import {
  collectSoftwareCatalog,
  isSoftwareCatalogTriggerPath,
} from './software-catalog.js'

const files = new Map<string, string>([
  ['package.json', JSON.stringify({ name: 'acme', private: true })],
  ['pnpm-workspace.yaml', "packages:\n  - 'apps/*'\n  - 'packages/*'\n"],
  [
    'apps/api/package.json',
    JSON.stringify({
      name: '@acme/api',
      dependencies: { '@acme/shared': 'workspace:*' },
    }),
  ],
  ['packages/shared/package.json', JSON.stringify({ name: '@acme/shared' })],
  [
    'apps/api/src/modules/invoices/invoices.routes.ts',
    "router.get('/invoices', list)\nrouter.post('/invoices/:id/send', send)\n",
  ],
  [
    'apps/api/prisma/schema/billing.prisma',
    'model Invoice {\n  id String @id\n}\n',
  ],
  ['apps/api/src/modules/invoices/invoices.test.ts', "router.get('/skip', x)"],
  ['node_modules/pkg/package.json', JSON.stringify({ name: 'pkg' })],
])

describe('collectSoftwareCatalog', () => {
  it('discovers packages, routes and models deterministically from files', () => {
    const first = collectSoftwareCatalog({
      files,
      commit: 'a'.repeat(40),
      repositoryId: 'repo_1',
    })
    const second = collectSoftwareCatalog({
      files: new Map([...files].reverse()),
      commit: 'a'.repeat(40),
      repositoryId: 'repo_1',
    })
    expect(second.payload).toEqual(first.payload)
    expect(first.payload.commit).toBe('a'.repeat(40))
    expect(first.counts.workspacePackages).toBeGreaterThanOrEqual(2)
    expect(first.counts.prismaModels).toBe(1)
    expect(first.counts.expressRoutes).toBeGreaterThanOrEqual(1)
    const paths = (first.payload.roots ?? []).map((root) => root.path)
    expect(paths).toContain('apps/api')
    expect(paths).toContain('packages/shared')
    expect(JSON.stringify(first.payload)).not.toContain('node_modules')
    expect(JSON.stringify(first.payload)).not.toContain('/skip')
  })

  it('records a dependency between workspace packages as a relation', () => {
    const { payload } = collectSoftwareCatalog({ files })
    const dependsOn = (payload.relations ?? []).filter(
      (relation) => relation.type !== 'contains'
    )
    expect(dependsOn.length).toBeGreaterThan(0)
  })
})

describe('isSoftwareCatalogTriggerPath', () => {
  it('reacts to structure files and ignores tests and build output', () => {
    expect(isSoftwareCatalogTriggerPath('pnpm-workspace.yaml')).toBe(true)
    expect(isSoftwareCatalogTriggerPath('apps/api/package.json')).toBe(true)
    expect(isSoftwareCatalogTriggerPath('apps/api/src/a.test.ts')).toBe(false)
    expect(isSoftwareCatalogTriggerPath('dist/index.js')).toBe(false)
    expect(isSoftwareCatalogTriggerPath('README.md')).toBe(false)
  })
})
