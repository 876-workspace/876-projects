import type {
  SoftwareModuleBook,
  SoftwareStatement,
} from '@876/projects/contracts'

const base = {
  projectId: 'prj_a',
  entityId: 'swent_late',
  why: null,
  scope: 'organization' as const,
  observedText: null,
  observedCommit: null,
  risk: 'low' as const,
  question: null,
  recommendedAnswer: null,
  answeredByUserId: null,
  answeredAt: null,
  reviewedByUserId: null,
  reviewedAt: null,
  decisionId: null,
  issueId: null,
  revision: 3,
  createdAt: 1,
  updatedAt: 2,
}

export function statementFixture(
  overrides: Partial<SoftwareStatement> & { id: string; title: string }
): SoftwareStatement {
  return {
    object: 'projects.software-statement',
    key: overrides.id,
    kind: 'rule',
    statement: `${overrides.title}.`,
    intent: 'agreed',
    observed: 'matches',
    facts: {
      agreed: 'agreed',
      observed: 'matches',
      verified: false,
      reviewed: false,
    },
    ...base,
    ...overrides,
  }
}

/** One module covering all four facts: agreed, code, proof, reviewed. */
export function moduleBookFixture(
  overrides: Partial<SoftwareModuleBook> = {}
): SoftwareModuleBook {
  const full = statementFixture({
    id: 'swst_full',
    title: 'A late fee is 2 percent',
    reviewedAt: 5,
    facts: {
      agreed: 'agreed',
      observed: 'matches',
      verified: true,
      reviewed: true,
    },
  })
  const differs = statementFixture({
    id: 'swst_differs',
    title: 'Fees stop after 90 days',
    observed: 'differs',
    observedText: 'The code keeps charging after 90 days.',
    issueId: 'iss_1',
    facts: {
      agreed: 'agreed',
      observed: 'differs',
      verified: false,
      reviewed: false,
    },
  })
  const question = statementFixture({
    id: 'swst_question',
    title: 'Are weekends counted',
    intent: 'undecided',
    observed: 'unknown',
    question: 'Do weekends count as overdue days?',
    recommendedAnswer: 'Yes, every calendar day counts.',
    facts: {
      agreed: 'undecided',
      observed: 'unknown',
      verified: false,
      reviewed: false,
    },
  })
  const limit = statementFixture({
    id: 'swst_limit',
    title: 'It never refunds a fee',
    kind: 'limitation',
  })
  const statements = [full, differs, question, limit]
  return {
    object: 'projects.software-module-book',
    project: { id: 'prj_a', key: 'INV', name: 'Invoice' },
    entity: {
      object: 'projects.software-entity',
      id: 'swent_late',
      projectId: 'prj_a',
      key: 'late-fees',
      name: 'Late fees',
      aliases: [],
      kind: 'module',
      profile: 'generic',
      summary: 'Charges a fee on overdue invoices.',
      lifecycle: 'active',
      docDepth: 'stub',
      reviewState: 'accepted',
      origin: 'seed',
      evidenceSource: 'repository',
      confidence: 'high',
      verificationState: 'confirmed',
      parentEntityId: null,
      docPageId: null,
      attributes: null,
      clientVisible: false,
      revision: 1,
      archivedAt: null,
      createdAt: 1,
      updatedAt: 1,
    },
    parent: null,
    children: [],
    overview: {
      purpose: 'Charges a fee on overdue invoices.',
      whatItDoes: [full.title],
      doesNotDo: [limit.title],
    },
    understanding: {
      object: 'projects.entity-understanding',
      entityId: 'swent_late',
      statements,
      examples: [
        {
          object: 'projects.software-example',
          id: 'swex_1',
          projectId: 'prj_a',
          entityId: 'swent_late',
          statementId: 'swst_full',
          title: 'Ten days overdue',
          given: 'An invoice of $100 is 10 days overdue',
          when: 'The late fee job runs',
          then: 'A $2 fee is added',
          input: null,
          expected: null,
          confirmedByUserId: null,
          confirmedAt: null,
          revision: 1,
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      setting: null,
      lifecycle: null,
      relations: [
        {
          id: 'rel_1',
          type: 'uses',
          confidence: 'confirmed',
          direction: 'out',
          entityId: 'swent_inv',
          entityKey: 'invoices',
          entityName: 'Invoices',
        },
      ],
      decisions: [],
      issues: [{ id: 'iss_1', identifier: 'INV-7', title: 'Fees never stop' }],
      pages: [],
      changes: [],
      coverage: {
        statements: 4,
        agreed: 3,
        verified: 1,
        reviewed: 1,
        differs: 1,
        undecided: 1,
      },
      truncated: false,
    },
    why: null,
    relations: [],
    bindings: [],
    statementBindings: [],
    statementProofs: [],
    settings: [],
    lifecycles: [],
    docsPages: [],
    workLinks: [],
    missingSource: false,
    ...overrides,
  }
}
