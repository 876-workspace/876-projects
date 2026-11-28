import type { z } from 'zod'

import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import type { RequestOptions, Result } from '../types.js'
import {
  behaviourChangeCheckResultSchema,
  behaviourChangeListSchema,
  behaviourChangeSchema,
  behaviourChangeSurpriseResultSchema,
  behaviourPlanCheckResultSchema,
  dailyReviewDeferResultSchema,
  dailyReviewNotifyResultSchema,
  dailyReviewSchema,
  entityUnderstandingSchema,
  glossaryTermListSchema,
  glossaryTermSchema,
  knowledgeSourceListSchema,
  knowledgeSourceSchema,
  knowledgeSyncResultSchema,
  lifecycleDefinitionListSchema,
  lifecycleDefinitionSchema,
  prBehaviourCheckResultSchema,
  softwareExampleListSchema,
  softwareExampleSchema,
  softwareSettingListSchema,
  softwareSettingSchema,
  softwareStatementListSchema,
  softwareStatementSchema,
  statementRevisionSchema,
  walkthroughDeletedSchema,
  walkthroughListSchema,
  walkthroughSchema,
  type BehaviourChange,
  type BehaviourChangeCheckInput,
  type BehaviourChangeCheckResult,
  type BehaviourChangeInput,
  type BehaviourChangePatch,
  type BehaviourChangeSurpriseInput,
  type BehaviourChangeSurpriseResult,
  type BehaviourPlanCheckInput,
  type BehaviourPlanCheckResult,
  type DailyReview,
  type DailyReviewDeferResult,
  type DailyReviewNotifyResult,
  type GlossaryTermInput,
  type GlossaryTermPatch,
  type KnowledgeSourceInput,
  type KnowledgeSourceRebind,
  type KnowledgeSyncInput,
  type LifecycleDefinitionInput,
  type PrBehaviourCheckInput,
  type PrBehaviourCheckResult,
  type SoftwareExampleInput,
  type SoftwareExamplePatch,
  type SoftwareSettingInput,
  type SoftwareStatementInput,
  type SoftwareStatementPatch,
  type WalkthroughInput,
  type WalkthroughPatch,
} from '../types/knowledge.js'

export interface BehaviourChangesResource {
  list(
    organizationId: string,
    projectId: string,
    query?: {
      entity?: string
      category?: string
      needs_review?: boolean
      limit?: number
      starting_after?: string
    },
    options?: RequestOptions
  ): Promise<Result<z.infer<typeof behaviourChangeListSchema>>>
  retrieve(
    organizationId: string,
    projectId: string,
    id: string,
    options?: RequestOptions
  ): Promise<Result<BehaviourChange>>
  create(
    organizationId: string,
    projectId: string,
    input: BehaviourChangeInput,
    options?: RequestOptions
  ): Promise<Result<BehaviourChange>>
  update(
    organizationId: string,
    projectId: string,
    id: string,
    input: BehaviourChangePatch,
    options?: RequestOptions
  ): Promise<Result<BehaviourChange>>
  surprise(
    organizationId: string,
    projectId: string,
    id: string,
    input?: BehaviourChangeSurpriseInput,
    options?: RequestOptions
  ): Promise<Result<BehaviourChangeSurpriseResult>>
  check(
    organizationId: string,
    projectId: string,
    input: BehaviourChangeCheckInput,
    options?: RequestOptions
  ): Promise<Result<BehaviourChangeCheckResult>>
  planCheck(
    organizationId: string,
    projectId: string,
    input: BehaviourPlanCheckInput,
    options?: RequestOptions
  ): Promise<Result<BehaviourPlanCheckResult>>
  prCheck(
    organizationId: string,
    projectId: string,
    input: PrBehaviourCheckInput,
    options?: RequestOptions
  ): Promise<Result<PrBehaviourCheckResult>>
}

export interface DailyReviewResource {
  get(
    organizationId: string,
    query?: {
      date?: string
      project?: string
      unread_window_days?: number
    },
    options?: RequestOptions
  ): Promise<Result<DailyReview>>
  forProject(
    organizationId: string,
    projectId: string,
    query?: {
      date?: string
      unread_window_days?: number
    },
    options?: RequestOptions
  ): Promise<Result<DailyReview>>
  deferQuestion(
    organizationId: string,
    statementId: string,
    input?: { date?: string },
    options?: RequestOptions
  ): Promise<Result<DailyReviewDeferResult>>
  notify(
    organizationId: string,
    input?: {
      date?: string
      project?: string
      userIds?: string[]
      includeEmpty?: boolean
    },
    options?: RequestOptions
  ): Promise<Result<DailyReviewNotifyResult>>
}

type Query = Record<string, string | number | boolean | undefined>

const enc = encodeURIComponent
const base = (organizationId: string) =>
  `/v1/organizations/${enc(organizationId)}`
const project = (organizationId: string, projectId: string) =>
  `${base(organizationId)}/projects/${enc(projectId)}`

function withQuery(path: string, query: Query = {}) {
  const params = new URLSearchParams()
  for (const [name, value] of Object.entries(query))
    if (value !== undefined) params.set(name, String(value))
  return params.size ? `${path}?${params.toString()}` : path
}

/** Agreed behaviour: statements, examples, settings, lifecycles, changes, terms and sources. */
export function createKnowledgeResource(runtime: Runtime) {
  const get = <T>(
    path: string,
    schema: z.ZodType<T>,
    options: RequestOptions = {}
  ) =>
    request(runtime, { method: 'GET', path, signal: options.signal }, schema)
  const send = <T>(
    method: 'POST' | 'PATCH' | 'PUT',
    path: string,
    body: unknown,
    schema: z.ZodType<T>,
    options: RequestOptions = {}
  ) => request(runtime, { method, path, body, signal: options.signal }, schema)
  const del = <T>(
    path: string,
    schema: z.ZodType<T>,
    options: RequestOptions = {}
  ) =>
    request(runtime, { method: 'DELETE', path, signal: options.signal }, schema)

  return {
    statements: {
      list: (
        organizationId: string,
        projectId: string,
        query: {
          entity?: string
          kind?: string
          intent?: string
          observed?: string
          q?: string
          limit?: number
          starting_after?: string
        } = {},
        options?: RequestOptions
      ) =>
        get(
          withQuery(`${project(organizationId, projectId)}/statements`, query),
          softwareStatementListSchema,
          options
        ),
      retrieve: (
        organizationId: string,
        projectId: string,
        id: string,
        options?: RequestOptions
      ) =>
        get(
          `${project(organizationId, projectId)}/statements/${enc(id)}`,
          softwareStatementSchema,
          options
        ),
      history: (
        organizationId: string,
        projectId: string,
        id: string,
        options?: RequestOptions
      ) =>
        get(
          `${project(organizationId, projectId)}/statements/${enc(id)}/history`,
          statementRevisionSchema.array(),
          options
        ),
      create: (
        organizationId: string,
        projectId: string,
        input: SoftwareStatementInput,
        options?: RequestOptions
      ) =>
        send(
          'POST',
          `${project(organizationId, projectId)}/statements`,
          input,
          softwareStatementSchema,
          options
        ),
      update: (
        organizationId: string,
        projectId: string,
        id: string,
        input: SoftwareStatementPatch,
        options?: RequestOptions
      ) =>
        send(
          'PATCH',
          `${project(organizationId, projectId)}/statements/${enc(id)}`,
          input,
          softwareStatementSchema,
          options
        ),
    },
    examples: {
      list: (
        organizationId: string,
        projectId: string,
        query: {
          entity?: string
          statement?: string
          limit?: number
          starting_after?: string
        } = {},
        options?: RequestOptions
      ) =>
        get(
          withQuery(`${project(organizationId, projectId)}/examples`, query),
          softwareExampleListSchema,
          options
        ),
      retrieve: (
        organizationId: string,
        projectId: string,
        id: string,
        options?: RequestOptions
      ) =>
        get(
          `${project(organizationId, projectId)}/examples/${enc(id)}`,
          softwareExampleSchema,
          options
        ),
      create: (
        organizationId: string,
        projectId: string,
        input: SoftwareExampleInput,
        options?: RequestOptions
      ) =>
        send(
          'POST',
          `${project(organizationId, projectId)}/examples`,
          input,
          softwareExampleSchema,
          options
        ),
      update: (
        organizationId: string,
        projectId: string,
        id: string,
        input: SoftwareExamplePatch,
        options?: RequestOptions
      ) =>
        send(
          'PATCH',
          `${project(organizationId, projectId)}/examples/${enc(id)}`,
          input,
          softwareExampleSchema,
          options
        ),
    },
    settings: {
      list: (
        organizationId: string,
        projectId: string,
        query: { limit?: number; starting_after?: string } = {},
        options?: RequestOptions
      ) =>
        get(
          withQuery(`${project(organizationId, projectId)}/settings`, query),
          softwareSettingListSchema,
          options
        ),
      retrieve: (
        organizationId: string,
        projectId: string,
        entityRef: string,
        options?: RequestOptions
      ) =>
        get(
          `${project(organizationId, projectId)}/settings/${enc(entityRef)}`,
          softwareSettingSchema,
          options
        ),
      upsert: (
        organizationId: string,
        projectId: string,
        input: SoftwareSettingInput,
        options?: RequestOptions
      ) =>
        send(
          'PUT',
          `${project(organizationId, projectId)}/settings`,
          input,
          softwareSettingSchema,
          options
        ),
    },
    lifecycles: {
      list: (
        organizationId: string,
        projectId: string,
        query: { limit?: number; starting_after?: string } = {},
        options?: RequestOptions
      ) =>
        get(
          withQuery(`${project(organizationId, projectId)}/lifecycles`, query),
          lifecycleDefinitionListSchema,
          options
        ),
      retrieve: (
        organizationId: string,
        projectId: string,
        entityRef: string,
        options?: RequestOptions
      ) =>
        get(
          `${project(organizationId, projectId)}/lifecycles/${enc(entityRef)}`,
          lifecycleDefinitionSchema,
          options
        ),
      replace: (
        organizationId: string,
        projectId: string,
        input: LifecycleDefinitionInput,
        options?: RequestOptions
      ) =>
        send(
          'PUT',
          `${project(organizationId, projectId)}/lifecycles`,
          input,
          lifecycleDefinitionSchema,
          options
        ),
    },
    behaviourChanges: ({
      list: (
        organizationId: string,
        projectId: string,
        query: {
          entity?: string
          category?: string
          needs_review?: boolean
          limit?: number
          starting_after?: string
        } = {},
        options?: RequestOptions
      ) =>
        get(
          withQuery(
            `${project(organizationId, projectId)}/behaviour-changes`,
            query
          ),
          behaviourChangeListSchema,
          options
        ),
      retrieve: (
        organizationId: string,
        projectId: string,
        id: string,
        options?: RequestOptions
      ) =>
        get(
          `${project(organizationId, projectId)}/behaviour-changes/${enc(id)}`,
          behaviourChangeSchema,
          options
        ),
      create: (
        organizationId: string,
        projectId: string,
        input: BehaviourChangeInput,
        options?: RequestOptions
      ) =>
        send(
          'POST',
          `${project(organizationId, projectId)}/behaviour-changes`,
          input,
          behaviourChangeSchema,
          options
        ),
      update: (
        organizationId: string,
        projectId: string,
        id: string,
        input: BehaviourChangePatch,
        options?: RequestOptions
      ) =>
        send(
          'PATCH',
          `${project(organizationId, projectId)}/behaviour-changes/${enc(id)}`,
          input,
          behaviourChangeSchema,
          options
        ),
      surprise: (
        organizationId: string,
        projectId: string,
        id: string,
        input: BehaviourChangeSurpriseInput = {},
        options?: RequestOptions
      ) =>
        send(
          'POST',
          `${project(organizationId, projectId)}/behaviour-changes/${enc(id)}/surprise`,
          input,
          behaviourChangeSurpriseResultSchema,
          options
        ),
      check: (
        organizationId: string,
        projectId: string,
        input: BehaviourChangeCheckInput,
        options?: RequestOptions
      ) =>
        send(
          'POST',
          `${project(organizationId, projectId)}/behaviour-changes/check`,
          input,
          behaviourChangeCheckResultSchema,
          options
        ),
      planCheck: (
        organizationId: string,
        projectId: string,
        input: BehaviourPlanCheckInput,
        options?: RequestOptions
      ) =>
        send(
          'POST',
          `${project(organizationId, projectId)}/behaviour-changes/plan-check`,
          input,
          behaviourPlanCheckResultSchema,
          options
        ),
      prCheck: (
        organizationId: string,
        projectId: string,
        input: PrBehaviourCheckInput,
        options?: RequestOptions
      ) =>
        send(
          'POST',
          `${project(organizationId, projectId)}/behaviour-changes/pr-check`,
          input,
          prBehaviourCheckResultSchema,
          options
        ),
    }) as BehaviourChangesResource,
    dailyReview: ({
      get: (
        organizationId: string,
        query: {
          date?: string
          project?: string
          unread_window_days?: number
        } = {},
        options?: RequestOptions
      ) =>
        get(
          withQuery(`${base(organizationId)}/daily-review`, query),
          dailyReviewSchema,
          options
        ),
      forProject: (
        organizationId: string,
        projectId: string,
        query: {
          date?: string
          unread_window_days?: number
        } = {},
        options?: RequestOptions
      ) =>
        get(
          withQuery(
            `${project(organizationId, projectId)}/daily-review`,
            query
          ),
          dailyReviewSchema,
          options
        ),
      deferQuestion: (
        organizationId: string,
        statementId: string,
        input: { date?: string } = {},
        options?: RequestOptions
      ) =>
        send(
          'POST',
          `${base(organizationId)}/daily-review/questions/${enc(statementId)}/defer`,
          input,
          dailyReviewDeferResultSchema,
          options
        ),
      notify: (
        organizationId: string,
        input: {
          date?: string
          project?: string
          userIds?: string[]
          includeEmpty?: boolean
        } = {},
        options?: RequestOptions
      ) =>
        send(
          'POST',
          `${base(organizationId)}/daily-review/notify`,
          input,
          dailyReviewNotifyResultSchema,
          options
        ),
    }) as DailyReviewResource,
    glossaryTerms: {
      list: (
        organizationId: string,
        query: {
          project?: string
          shared?: boolean
          status?: string
          q?: string
          limit?: number
          starting_after?: string
        } = {},
        options?: RequestOptions
      ) =>
        get(
          withQuery(`${base(organizationId)}/glossary-terms`, query),
          glossaryTermListSchema,
          options
        ),
      retrieve: (organizationId: string, id: string, options?: RequestOptions) =>
        get(
          `${base(organizationId)}/glossary-terms/${enc(id)}`,
          glossaryTermSchema,
          options
        ),
      create: (
        organizationId: string,
        input: GlossaryTermInput,
        options?: RequestOptions
      ) =>
        send(
          'POST',
          `${base(organizationId)}/glossary-terms`,
          input,
          glossaryTermSchema,
          options
        ),
      update: (
        organizationId: string,
        id: string,
        input: GlossaryTermPatch,
        options?: RequestOptions
      ) =>
        send(
          'PATCH',
          `${base(organizationId)}/glossary-terms/${enc(id)}`,
          input,
          glossaryTermSchema,
          options
        ),
    },
    knowledgeSources: {
      list: (
        organizationId: string,
        query: {
          kind?: string
          state?: string
          repository?: string
          limit?: number
          starting_after?: string
        } = {},
        options?: RequestOptions
      ) =>
        get(
          withQuery(`${base(organizationId)}/knowledge-sources`, query),
          knowledgeSourceListSchema,
          options
        ),
      retrieve: (organizationId: string, id: string, options?: RequestOptions) =>
        get(
          `${base(organizationId)}/knowledge-sources/${enc(id)}`,
          knowledgeSourceSchema,
          options
        ),
      upsert: (
        organizationId: string,
        input: KnowledgeSourceInput,
        options?: RequestOptions
      ) =>
        send(
          'PUT',
          `${base(organizationId)}/knowledge-sources`,
          input,
          knowledgeSourceSchema,
          options
        ),
      sync: (
        organizationId: string,
        input: KnowledgeSyncInput,
        options?: RequestOptions
      ) =>
        send(
          'POST',
          `${base(organizationId)}/knowledge-sources/sync`,
          input,
          knowledgeSyncResultSchema,
          options
        ),
      rebind: (
        organizationId: string,
        id: string,
        input: KnowledgeSourceRebind,
        options?: RequestOptions
      ) =>
        send(
          'PATCH',
          `${base(organizationId)}/knowledge-sources/${enc(id)}`,
          input,
          knowledgeSourceSchema,
          options
        ),
    },
    walkthroughs: {
      list: (
        organizationId: string,
        projectId: string,
        query: {
          entity?: string
          limit?: number
          starting_after?: string
        } = {},
        options?: RequestOptions
      ) =>
        get(
          withQuery(`${project(organizationId, projectId)}/walkthroughs`, query),
          walkthroughListSchema,
          options
        ),
      retrieve: (
        organizationId: string,
        projectId: string,
        id: string,
        options?: RequestOptions
      ) =>
        get(
          `${project(organizationId, projectId)}/walkthroughs/${enc(id)}`,
          walkthroughSchema,
          options
        ),
      create: (
        organizationId: string,
        projectId: string,
        input: WalkthroughInput,
        options?: RequestOptions
      ) =>
        send(
          'POST',
          `${project(organizationId, projectId)}/walkthroughs`,
          input,
          walkthroughSchema,
          options
        ),
      update: (
        organizationId: string,
        projectId: string,
        id: string,
        input: WalkthroughPatch,
        options?: RequestOptions
      ) =>
        send(
          'PATCH',
          `${project(organizationId, projectId)}/walkthroughs/${enc(id)}`,
          input,
          walkthroughSchema,
          options
        ),
      delete: (
        organizationId: string,
        projectId: string,
        id: string,
        options?: RequestOptions
      ) =>
        del(
          `${project(organizationId, projectId)}/walkthroughs/${enc(id)}`,
          walkthroughDeletedSchema,
          options
        ),
    },
    understanding: (
      organizationId: string,
      projectId: string,
      entityRef: string,
      options?: RequestOptions
    ) =>
      get(
        `${project(organizationId, projectId)}/software-entities/${enc(entityRef)}/understanding`,
        entityUnderstandingSchema,
        options
      ),
  }
}
