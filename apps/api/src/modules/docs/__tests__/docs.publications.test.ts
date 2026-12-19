import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  tenants: { resolveTenant: vi.fn() },
  projects: { resolveProject: vi.fn() },
}))
vi.mock('../../tenants/index.js', () => mocks.tenants)
vi.mock('../../projects/index.js', () => mocks.projects)
vi.mock('../../../db/index.js', () => ({ prisma: {} }))

const {
  candidateSlug,
  defaultPublicationTitle,
  provisionPublicationTx,
  publicationPosition,
} = await import('../docs.publications.repository.js')
const { buildPageTree } = await import('../docs.publications.js')

type Row = Record<string, unknown>

/** A fake of the Prisma calls provisioning makes, with the two unique keys. */
function fakeDb(seed: Row[] = []) {
  const rows: Row[] = [...seed]
  const db = {
    project: {
      findFirst: vi.fn(async () => ({ name: '876 Projects' })),
    },
    softwareEntity: {
      findFirst: vi.fn(async ({ where }: { where: { id: string } }) =>
        where.id === 'swent_support'
          ? { key: 'packages/crm-support', name: 'Support' }
          : where.id === 'swent_management'
            ? { key: 'packages/crm-management', name: 'Management' }
            : null
      ),
    },
    docsPublication: {
      findFirst: vi.fn(
        async ({ where }: { where: Row }) =>
          rows.find(
            (row) =>
              row.tenantId === where.tenantId &&
              row.projectId === where.projectId &&
              row.kind === where.kind &&
              row.subjectEntityId === where.subjectEntityId
          ) ?? null
      ),
      createMany: vi.fn(async ({ data }: { data: Row[] }) => {
        let count = 0
        for (const row of data) {
          const conflict = rows.some(
            (existing) =>
              existing.tenantId === row.tenantId &&
              existing.projectId === row.projectId &&
              (existing.slug === row.slug ||
                (existing.kind === row.kind &&
                  existing.subjectEntityId === row.subjectEntityId))
          )
          if (!conflict) {
            rows.push(row)
            count += 1
          }
        }
        return { count }
      }),
    },
  }
  return { db, rows }
}

const base = { tenantId: 'ten_1', projectId: 'prj_1' }

describe('provisionPublicationTx', () => {
  beforeEach(() => vi.clearAllMocks())

  it('creates one publication when provisioned twice', async () => {
    const { db, rows } = fakeDb()
    const first = await provisionPublicationTx(db as never, {
      ...base,
      kind: 'api-reference',
    })
    const second = await provisionPublicationTx(db as never, {
      ...base,
      kind: 'api-reference',
    })
    expect(rows).toHaveLength(1)
    expect(first.created).toBe(true)
    expect(second.created).toBe(false)
    expect(second.publication.id).toBe(first.publication.id)
    expect(first.publication).toMatchObject({
      kind: 'api-reference',
      title: '876 Projects API reference',
      slug: 'api-reference',
      subjectEntityId: null,
      position: publicationPosition('api-reference'),
    })
  })

  it('holds two sdk-reference publications with different subjects', async () => {
    const { db, rows } = fakeDb()
    const support = await provisionPublicationTx(db as never, {
      ...base,
      kind: 'sdk-reference',
      subjectEntityId: 'swent_support',
    })
    const management = await provisionPublicationTx(db as never, {
      ...base,
      kind: 'sdk-reference',
      subjectEntityId: 'swent_management',
    })
    expect(rows).toHaveLength(2)
    expect(support.publication).toMatchObject({
      title: '876 Projects Support SDK reference',
      slug: 'sdk-reference-packages-crm-support',
    })
    expect(management.publication).toMatchObject({
      title: '876 Projects Management SDK reference',
      slug: 'sdk-reference-packages-crm-management',
    })
  })

  it('moves to a numbered slug when the slug is taken by another publication', async () => {
    const { db, rows } = fakeDb([
      {
        id: 'dpbk_custom',
        ...base,
        kind: 'guides',
        slug: 'api-reference',
        subjectEntityId: 'swent_other',
      },
    ])
    const result = await provisionPublicationTx(db as never, {
      ...base,
      kind: 'api-reference',
    })
    expect(result.publication.slug).toBe('api-reference-2')
    expect(rows).toHaveLength(2)
  })

  it('keeps a caller title and refuses a subject outside the project', async () => {
    const { db } = fakeDb()
    const titled = await provisionPublicationTx(db as never, {
      ...base,
      kind: 'error-reference',
      title: 'Storage error reference',
    })
    expect(titled.publication.title).toBe('Storage error reference')
    await expect(
      provisionPublicationTx(db as never, {
        ...base,
        kind: 'sdk-reference',
        subjectEntityId: 'swent_unknown',
      })
    ).rejects.toThrow('Publication subject entity not found in this project.')
  })

  it('builds default titles and slugs from the set label', () => {
    expect(
      defaultPublicationTitle('876 Storage', 'error-reference', null)
    ).toBe('876 Storage Error reference')
    expect(candidateSlug('sdk-reference', 'packages/storage', 3)).toBe(
      'sdk-reference-packages-storage-3'
    )
  })
})

describe('buildPageTree', () => {
  const page = (
    id: string,
    parentPageId: string | null,
    navigationOrder: number | null = null
  ) => ({
    id,
    key: id,
    title: id.toUpperCase(),
    unitKind: null,
    unitKey: null,
    parentPageId,
    navigationOrder,
  })

  it('nests children under parents in navigation order, then key', () => {
    const tree = buildPageTree([
      page('b', 'root', 2),
      page('a', 'root', 1),
      page('c', 'root'),
      page('root', null),
    ])
    expect(tree.map((node) => node.id)).toEqual(['root'])
    expect(tree[0]!.children.map((node) => node.id)).toEqual(['a', 'b', 'c'])
  })

  it('treats a page whose parent is in another publication as a root', () => {
    const tree = buildPageTree([page('x', 'elsewhere'), page('y', null)])
    expect(tree.map((node) => node.id).sort()).toEqual(['x', 'y'])
  })

  it('lists every page once even when parents form a cycle', () => {
    const tree = buildPageTree([page('p', 'q'), page('q', 'p')])
    const ids: string[] = []
    const walk = (nodes: typeof tree) =>
      nodes.forEach((node) => {
        ids.push(node.id)
        walk(node.children)
      })
    walk(tree)
    expect(ids.sort()).toEqual(['p', 'q'])
  })
})
