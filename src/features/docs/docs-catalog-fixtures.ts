import type {
  DocsCatalog,
  DocsPagePlacement,
  DocsSetMenu,
} from '@876/projects/contracts'

type Set = DocsCatalog['projectSets'][number]

export const guidesSet: Set = {
  key: 'guides',
  label: 'Guides',
  pageCount: 3,
  reference: false,
}
export const apiSet: Set = {
  key: 'api-reference',
  label: 'API reference',
  pageCount: 4,
  reference: true,
}

/** Projects with a Projects API product (overview, guides, API reference). */
export function catalogFixture(over: Partial<DocsCatalog> = {}): DocsCatalog {
  return {
    object: 'projects.docs-catalog',
    project: {
      id: 'prj_1',
      key: 'PROJ',
      name: 'PROJ',
      description: 'The Projects product.',
    },
    products: [
      {
        entityId: 'ent_api',
        key: 'projects-api',
        name: 'Projects API',
        kind: 'service',
        summary: 'The HTTP API.',
        overviewPageKey: 'projects-api/overview',
        sets: [
          {
            key: 'overview',
            label: 'Overview',
            pageCount: 1,
            reference: false,
          },
          guidesSet,
          apiSet,
        ],
      },
    ],
    projectSets: [guidesSet],
    projectOverviewPageKey: null,
    ...over,
  }
}

export function menuFixture(over: Partial<DocsSetMenu> = {}): DocsSetMenu {
  return {
    object: 'projects.docs-set',
    product: { entityId: 'ent_api', key: 'projects-api', name: 'Projects API' },
    set: { key: 'api-reference', label: 'API reference', reference: true },
    groups: [
      {
        key: 'issues',
        title: 'Issues',
        items: [
          {
            pageId: 'pg_issues',
            pageKey: 'projects-api/issues',
            title: 'The Issue object',
            summary: 'An Issue.',
            anchor: null,
            operation: 'object',
            method: null,
            depth: 0,
          },
          {
            pageId: 'pg_issues',
            pageKey: 'projects-api/issues',
            title: 'Create an Issue',
            summary: null,
            anchor: 'issues-create',
            operation: 'create',
            method: 'POST',
            depth: 0,
          },
        ],
      },
      {
        key: 'goals',
        title: 'Goals',
        items: [
          {
            pageId: 'pg_goals',
            pageKey: 'projects-api/goals',
            title: 'The Goal object',
            summary: null,
            anchor: null,
            operation: 'object',
            method: null,
            depth: 0,
          },
        ],
      },
    ],
    ...over,
  }
}

export function placementFixture(
  over: Partial<NonNullable<DocsPagePlacement>> = {}
): NonNullable<DocsPagePlacement> {
  return {
    product: { entityId: 'ent_api', key: 'projects-api', name: 'Projects API' },
    set: { key: 'api-reference', label: 'API reference', reference: true },
    ...over,
  }
}
