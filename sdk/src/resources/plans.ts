import { request } from '../request.js'
import { z } from 'zod'
import type { Runtime } from '../runtime.js'
import type { RequestOptions } from '../types.js'
import { createListSchema } from '../list-schema.js'
import {
  planLineageSchema,
  type PlanSupersedeInput,
} from '../types/plan-lineage.js'
import {
  planExportSchema,
  planListSchema,
  planDocumentSummarySchema,
  planDocumentSchema,
  type PlanDocumentKind,
  planPageSummaryListSchema,
  planRevisionListSchema,
  planSchema,
  planDryRunSchema,
  planFeedbackSchema,
  planFeedbackListSchema,
  type PlanFeedbackCreateInput,
  type PlanFeedbackResolveInput,
  type PlanFeedbackQuery,
  type PlanDryRun,
  type Plan,
  type CreatePlanInput,
  type UpdatePlanInput,
  type DocumentLink,
  type ListPlanSummariesQuery,
  type PlanExportOptions,
  type PlansQuery,
  type PlanWorkInput,
} from '../plans.js'
import {
  phaseNoteListSchema,
  phaseNoteSchema,
  planPhaseListSchema,
  planPhaseSchema,
  type CreatePhaseNoteInput,
  type CreatePlanPhaseInput,
  type UpdatePlanPhaseInput,
} from '../plan-phases.js'

const phaseDocsDraftSchema = z.object({
  object: z.literal('projects.phase-docs-draft'),
  phaseId: z.string(),
  markdown: z.string(),
})

export function createPlansResource(runtime: Runtime) {
  function root(org: string, project: string) {
    return `/v1/organizations/${encodeURIComponent(org)}/projects/${encodeURIComponent(project)}/plans`
  }
  function item(org: string, project: string, planId: string) {
    return `${root(org, project)}/${encodeURIComponent(planId)}`
  }
  function phaseItem(
    org: string,
    project: string,
    planId: string,
    phaseId: string
  ) {
    return `${item(org, project, planId)}/phases/${encodeURIComponent(phaseId)}`
  }
  const phases = {
    list(
      org: string,
      project: string,
      planId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${item(org, project, planId)}/phases`,
          signal: options.signal,
        },
        planPhaseListSchema
      )
    },
    create(
      org: string,
      project: string,
      planId: string,
      input: CreatePlanPhaseInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${item(org, project, planId)}/phases`,
          body: input,
          signal: options.signal,
        },
        planPhaseSchema
      )
    },
    retrieve(
      org: string,
      project: string,
      planId: string,
      phaseId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: phaseItem(org, project, planId, phaseId),
          signal: options.signal,
        },
        planPhaseSchema
      )
    },
    update(
      org: string,
      project: string,
      planId: string,
      phaseId: string,
      input: UpdatePlanPhaseInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: phaseItem(org, project, planId, phaseId),
          body: input,
          signal: options.signal,
        },
        planPhaseSchema
      )
    },
    /** Replaces the phase's Issue links with exactly `issueIds`. */
    setIssues(
      org: string,
      project: string,
      planId: string,
      phaseId: string,
      issueIds: string[],
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PUT',
          path: `${phaseItem(org, project, planId, phaseId)}/issues`,
          body: { issueIds },
          signal: options.signal,
        },
        planPhaseSchema
      )
    },
    addNote(
      org: string,
      project: string,
      planId: string,
      phaseId: string,
      input: CreatePhaseNoteInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${phaseItem(org, project, planId, phaseId)}/notes`,
          body: input,
          signal: options.signal,
        },
        phaseNoteSchema
      )
    },
    /** Marks a blocker note resolved; resolving twice keeps the first time. */
    resolveNote(
      org: string,
      project: string,
      planId: string,
      phaseId: string,
      noteId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${phaseItem(org, project, planId, phaseId)}/notes/${encodeURIComponent(noteId)}/resolve`,
          signal: options.signal,
        },
        z.object({ id: z.string(), resolved: z.literal(true) })
      )
    },
    /** Computed on demand from stored records; never persisted. */
    docsDraft(
      org: string,
      project: string,
      planId: string,
      phaseId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${phaseItem(org, project, planId, phaseId)}/docs-draft`,
          signal: options.signal,
        },
        phaseDocsDraftSchema
      )
    },
    /** Newest first. */
    listNotes(
      org: string,
      project: string,
      planId: string,
      phaseId: string,
      query: { limit?: number } & RequestOptions = {}
    ) {
      const suffix = query.limit ? `?limit=${query.limit}` : ''
      return request(
        runtime,
        {
          method: 'GET',
          path: `${phaseItem(org, project, planId, phaseId)}/notes${suffix}`,
          signal: query.signal,
        },
        phaseNoteListSchema
      )
    },
  }
  return {
    phases,
    documents: {
      list(
        org: string,
        planId: string,
        query: { kind?: PlanDocumentKind } & RequestOptions = {}
      ) {
        const search = new URLSearchParams()
        if (query.kind !== undefined) search.set('kind', query.kind)
        const suffix = search.size > 0 ? `?${search}` : ''
        return request(
          runtime,
          {
            method: 'GET',
            path: `/v1/organizations/${encodeURIComponent(org)}/plans/${encodeURIComponent(planId)}/documents${suffix}`,
            signal: query.signal,
          },
          z.object({
            object: z.literal('list'),
            data: z.array(planDocumentSummarySchema),
          })
        )
      },
      get(
        org: string,
        planId: string,
        path: string,
        options: RequestOptions = {}
      ) {
        const search = new URLSearchParams({ path })
        return request(
          runtime,
          {
            method: 'GET',
            path: `/v1/organizations/${encodeURIComponent(org)}/plans/${encodeURIComponent(planId)}/documents/by-path?${search}`,
            signal: options.signal,
          },
          planDocumentSchema
        )
      },
    },
    describeExhibits(
      org: string,
      project: string,
      ids: string[],
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(org, project)}/-/exhibits/describe`,
          body: { ids },
          signal: options.signal,
        },
        z.object({
          exhibits: z.array(
            z.object({
              id: z.string(),
              version: z.number(),
              carrier: z.enum(['block', 'exhibit']),
              summary: z.string(),
              whenToUse: z.string(),
              whenNotToUse: z.string(),
              jsonSchema: z.unknown(),
              examples: z.array(z.unknown()),
            })
          ),
          missing: z.array(z.string()),
        })
      )
    },
    supersede(
      org: string,
      project: string,
      successor: string,
      input: PlanSupersedeInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${item(org, project, successor)}/supersede`,
          body: input,
          signal: options.signal,
        },
        planLineageSchema
      )
    },
    lineage(
      org: string,
      project: string,
      planId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${item(org, project, planId)}/lineage`,
          signal: options.signal,
        },
        createListSchema(planLineageSchema)
      )
    },
    createWork(
      org: string,
      project: string,
      planId: string,
      input: PlanWorkInput,
      authorUserId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${item(org, project, planId)}/work`,
          body: { input, authorUserId },
          signal: options.signal,
        },
        planSchema
      )
    },
    list(
      org: string,
      project: string,
      query: Partial<PlansQuery> & RequestOptions = {}
    ) {
      const search = new URLSearchParams()
      for (const key of [
        'status',
        'kind',
        'goalId',
        'q',
        'folder',
        'limit',
        'starting_after',
      ] as const)
        if (query[key] !== undefined) search.set(key, String(query[key]))
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(org, project)}?${search}`,
          signal: query.signal,
        },
        planListSchema
      )
    },
    retrieve(
      org: string,
      project: string,
      planId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: item(org, project, planId),
          signal: options.signal,
        },
        planSchema
      )
    },
    create<T extends CreatePlanInput>(
      org: string,
      project: string,
      input: T,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: root(org, project),
          body: input,
          signal: options.signal,
        },
        (input.dryRun ? planDryRunSchema : planSchema) as unknown as z.ZodType<
          T extends { dryRun: true } ? PlanDryRun : Plan
        >
      )
    },
    update<T extends UpdatePlanInput>(
      org: string,
      project: string,
      planId: string,
      input: T,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: item(org, project, planId),
          body: input,
          signal: options.signal,
        },
        (input.dryRun ? planDryRunSchema : planSchema) as unknown as z.ZodType<
          T extends { dryRun: true } ? PlanDryRun : Plan
        >
      )
    },
    linksUpdate(
      org: string,
      project: string,
      planId: string,
      associations: DocumentLink[],
      author: { authorUserId?: string; authorExecutionId?: string } = {},
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PUT',
          path: `${item(org, project, planId)}/links`,
          body: { associations, ...author },
          signal: options.signal,
        },
        planSchema
      )
    },
    history(
      org: string,
      project: string,
      planId: string,
      query: { limit?: number; starting_after?: string } & RequestOptions = {}
    ) {
      const search = new URLSearchParams()
      if (query.limit) search.set('limit', String(query.limit))
      if (query.starting_after)
        search.set('starting_after', query.starting_after)
      return request(
        runtime,
        {
          method: 'GET',
          path: `${item(org, project, planId)}/history?${search}`,
          signal: query.signal,
        },
        planRevisionListSchema
      )
    },
    export(
      org: string,
      project: string,
      planId: string,
      options: RequestOptions & PlanExportOptions = {}
    ) {
      const search = new URLSearchParams()
      if (options.format) search.set('format', options.format)
      if (options.revisionId) search.set('revisionId', options.revisionId)
      const query = search.size > 0 ? `?${search}` : ''
      return request(
        runtime,
        {
          method: 'GET',
          path: `${item(org, project, planId)}/export${query}`,
          signal: options.signal,
        },
        planExportSchema
      )
    },
    summaries(
      org: string,
      project: string,
      query: ListPlanSummariesQuery & RequestOptions = {}
    ) {
      const { signal, ...params } = query
      const search = new URLSearchParams()
      if (typeof params.limit === 'number')
        search.set('limit', String(params.limit))
      if (params.startingAfter)
        search.set('starting_after', params.startingAfter)
      if (params.issueId) search.set('issueId', params.issueId)
      if (params.runId) search.set('runId', params.runId)
      const suffix = search.size > 0 ? `?${search}` : ''
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(org, project)}/-/summaries${suffix}`,
          signal,
        },
        planPageSummaryListSchema
      )
    },
    createFeedback(
      org: string,
      project: string,
      planId: string,
      input: PlanFeedbackCreateInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${item(org, project, planId)}/feedback`,
          body: input,
          signal: options.signal,
        },
        planFeedbackSchema
      )
    },
    listFeedback(
      org: string,
      project: string,
      planId: string,
      query: PlanFeedbackQuery & RequestOptions = {}
    ) {
      const search = new URLSearchParams()
      if (query.revisionId) search.set('revisionId', query.revisionId)
      const suffix = search.size > 0 ? `?${search}` : ''
      return request(
        runtime,
        {
          method: 'GET',
          path: `${item(org, project, planId)}/feedback${suffix}`,
          signal: query.signal,
        },
        planFeedbackListSchema
      )
    },
    resolveFeedback(
      org: string,
      project: string,
      feedbackId: string,
      input: PlanFeedbackResolveInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(org, project)}/feedback/${encodeURIComponent(feedbackId)}/resolve`,
          body: input,
          signal: options.signal,
        },
        planFeedbackSchema
      )
    },
    feedback: {
      create(
        org: string,
        project: string,
        planId: string,
        input: PlanFeedbackCreateInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${item(org, project, planId)}/feedback`,
            body: input,
            signal: options.signal,
          },
          planFeedbackSchema
        )
      },
      list(
        org: string,
        project: string,
        planId: string,
        query: PlanFeedbackQuery & RequestOptions = {}
      ) {
        const search = new URLSearchParams()
        if (query.revisionId) search.set('revisionId', query.revisionId)
        const suffix = search.size > 0 ? `?${search}` : ''
        return request(
          runtime,
          {
            method: 'GET',
            path: `${item(org, project, planId)}/feedback${suffix}`,
            signal: query.signal,
          },
          planFeedbackListSchema
        )
      },
      resolve(
        org: string,
        project: string,
        feedbackId: string,
        input: PlanFeedbackResolveInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${root(org, project)}/feedback/${encodeURIComponent(feedbackId)}/resolve`,
            body: input,
            signal: options.signal,
          },
          planFeedbackSchema
        )
      },
    },
  }
}
