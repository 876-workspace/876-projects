import {
  appendActivityFilter,
  type ActivityFilterQuery,
} from '../activity-kinds.js'
import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import {
  goalCommentListSchema,
  goalCommentSchema,
  goalCustomFieldListSchema,
  goalCustomFieldSchema,
  goalCustomFieldValueListSchema,
  goalDeletedSchema,
  goalDetailListSchema,
  goalDetailSchema,
  goalEventListSchema,
  goalSummarySchema,
  goalPlanningSchema,
  goalWorkspaceSchema,
  goalSectionSchema,
  goalAcceptanceCriterionSchema,
  goalDependencySchema,
  type CreateGoalSectionInput,
  type UpdateGoalSectionInput,
  type CreateGoalAcceptanceCriterionInput,
  type UpdateGoalAcceptanceCriterionInput,
  type CreateGoalDependencyInput,
  type CloneGoalInput,
  type CreateGoalCommentInput,
  type CreateGoalCustomFieldInput,
  type CreateGoalWithActorInput,
  type DeleteGoalInput,
  type SetGoalCustomFieldsInput,
  type UpdateGoalCommentInput,
  type UpdateGoalCustomFieldInput,
  type UpdateGoalWithActorInput,
} from '../goal-details.js'
import {
  deletedSchema,
  type GoalListParams,
  type RequestOptions,
} from '../types.js'

function root(organizationId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/goals`
}

function fieldsRoot(organizationId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/goal-custom-fields`
}

function toQueryString(
  projectId: string,
  options: Omit<GoalListParams, 'projectId'>
) {
  const search = new URLSearchParams({ projectId })
  if (options.status) search.set('status', options.status)
  if (options.q) search.set('q', options.q)
  if (options.teamId) search.set('teamId', options.teamId)
  if (options.ownerUserId) search.set('ownerUserId', options.ownerUserId)
  if (options.limit !== undefined) search.set('limit', String(options.limit))
  if (options.after) search.set('after', options.after)
  return `?${search.toString()}`
}

function allQueryString(options: {
  status?: 'open' | 'completed' | 'canceled' | undefined
  q?: string | undefined
  teamId?: string | undefined
  ownerUserId?: string | undefined
  projectId?: string | undefined
  limit?: number | undefined
  after?: string | undefined
}) {
  const search = new URLSearchParams()
  if (options.status) search.set('status', options.status)
  if (options.q) search.set('q', options.q)
  if (options.teamId) search.set('teamId', options.teamId)
  if (options.ownerUserId) search.set('ownerUserId', options.ownerUserId)
  if (options.projectId) search.set('projectId', options.projectId)
  if (options.limit !== undefined) search.set('limit', String(options.limit))
  if (options.after) search.set('after', options.after)
  return search.size ? `?${search.toString()}` : ''
}

export function createGoalsResource(runtime: Runtime) {
  return {
    list(
      organizationId: string,
      projectId: string,
      options: Omit<GoalListParams, 'projectId'> & RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}${toQueryString(projectId, options)}`,
          signal: options.signal,
        },
        goalDetailListSchema
      )
    },
    listAll(
      organizationId: string,
      options: {
        status?: 'open' | 'completed' | 'canceled'
        q?: string
        teamId?: string
        ownerUserId?: string
        projectId?: string
        limit?: number
        after?: string
        signal?: AbortSignal
      } = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/all${allQueryString(options)}`,
          signal: options.signal,
        },
        goalDetailListSchema
      )
    },
    create(
      organizationId: string,
      input: CreateGoalWithActorInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: root(organizationId),
          body: input,
          signal: options.signal,
        },
        goalDetailSchema
      )
    },
    retrieve(organizationId: string, id: string, options: RequestOptions = {}) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/${encodeURIComponent(id)}`,
          signal: options.signal,
        },
        goalDetailSchema
      )
    },
    update(
      organizationId: string,
      id: string,
      input: UpdateGoalWithActorInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: `${root(organizationId)}/${encodeURIComponent(id)}`,
          body: input,
          signal: options.signal,
        },
        goalDetailSchema
      )
    },
    delete(
      organizationId: string,
      id: string,
      options: DeleteGoalInput & RequestOptions = {}
    ) {
      const search = new URLSearchParams()
      if (options.clearIssues !== undefined)
        search.set('clearIssues', String(options.clearIssues))
      if (options.actorUserId) search.set('actorUserId', options.actorUserId)
      const suffix = search.size ? `?${search.toString()}` : ''
      return request(
        runtime,
        {
          method: 'DELETE',
          path: `${root(organizationId)}/${encodeURIComponent(id)}${suffix}`,
          signal: options.signal,
        },
        goalDeletedSchema
      )
    },
    summary: {
      retrieve(
        organizationId: string,
        id: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${root(organizationId)}/${encodeURIComponent(id)}/summary`,
            signal: options.signal,
          },
          goalSummarySchema
        )
      },
    },
    workspace: {
      retrieve(
        organizationId: string,
        id: string,
        query: { limit?: number; startingAfter?: string } & RequestOptions = {}
      ) {
        const search = new URLSearchParams()
        if (query.limit !== undefined) search.set('limit', String(query.limit))
        if (query.startingAfter)
          search.set('starting_after', query.startingAfter)
        const suffix = search.size ? `?${search.toString()}` : ''
        return request(
          runtime,
          {
            method: 'GET',
            path: `${root(organizationId)}/${encodeURIComponent(id)}/workspace${suffix}`,
            signal: query.signal,
          },
          goalWorkspaceSchema
        )
      },
    },
    planning: {
      retrieve(
        organizationId: string,
        id: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${root(organizationId)}/${encodeURIComponent(id)}/planning`,
            signal: options.signal,
          },
          goalPlanningSchema
        )
      },
      sections: {
        create(
          organizationId: string,
          id: string,
          input: CreateGoalSectionInput,
          options: RequestOptions = {}
        ) {
          return request(
            runtime,
            {
              method: 'POST',
              path: `${root(organizationId)}/${encodeURIComponent(id)}/sections`,
              body: input,
              signal: options.signal,
            },
            goalSectionSchema
          )
        },
        update(
          organizationId: string,
          id: string,
          sectionId: string,
          input: UpdateGoalSectionInput,
          options: RequestOptions = {}
        ) {
          return request(
            runtime,
            {
              method: 'PATCH',
              path: `${root(organizationId)}/${encodeURIComponent(id)}/sections/${encodeURIComponent(sectionId)}`,
              body: input,
              signal: options.signal,
            },
            goalSectionSchema
          )
        },
        del(
          organizationId: string,
          id: string,
          sectionId: string,
          options: RequestOptions = {}
        ) {
          return request(
            runtime,
            {
              method: 'DELETE',
              path: `${root(organizationId)}/${encodeURIComponent(id)}/sections/${encodeURIComponent(sectionId)}`,
              signal: options.signal,
            },
            deletedSchema
          )
        },
      },
      exitCriteria: {
        create(
          organizationId: string,
          id: string,
          input: CreateGoalAcceptanceCriterionInput,
          options: RequestOptions = {}
        ) {
          return request(
            runtime,
            {
              method: 'POST',
              path: `${root(organizationId)}/${encodeURIComponent(id)}/exit-criteria`,
              body: input,
              signal: options.signal,
            },
            goalAcceptanceCriterionSchema
          )
        },
        update(
          organizationId: string,
          id: string,
          criterionId: string,
          input: UpdateGoalAcceptanceCriterionInput,
          options: RequestOptions = {}
        ) {
          return request(
            runtime,
            {
              method: 'PATCH',
              path: `${root(organizationId)}/${encodeURIComponent(id)}/exit-criteria/${encodeURIComponent(criterionId)}`,
              body: input,
              signal: options.signal,
            },
            goalAcceptanceCriterionSchema
          )
        },
        del(
          organizationId: string,
          id: string,
          criterionId: string,
          options: RequestOptions = {}
        ) {
          return request(
            runtime,
            {
              method: 'DELETE',
              path: `${root(organizationId)}/${encodeURIComponent(id)}/exit-criteria/${encodeURIComponent(criterionId)}`,
              signal: options.signal,
            },
            deletedSchema
          )
        },
      },
      dependencies: {
        create(
          organizationId: string,
          id: string,
          input: CreateGoalDependencyInput,
          options: RequestOptions = {}
        ) {
          return request(
            runtime,
            {
              method: 'POST',
              path: `${root(organizationId)}/${encodeURIComponent(id)}/dependencies`,
              body: input,
              signal: options.signal,
            },
            goalDependencySchema
          )
        },
        del(
          organizationId: string,
          id: string,
          dependencyId: string,
          options: RequestOptions = {}
        ) {
          return request(
            runtime,
            {
              method: 'DELETE',
              path: `${root(organizationId)}/${encodeURIComponent(id)}/dependencies/${encodeURIComponent(dependencyId)}`,
              signal: options.signal,
            },
            deletedSchema
          )
        },
      },
    },
    comments: {
      list(organizationId: string, id: string, options: RequestOptions = {}) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${root(organizationId)}/${encodeURIComponent(id)}/comments`,
            signal: options.signal,
          },
          goalCommentListSchema
        )
      },
      create(
        organizationId: string,
        id: string,
        input: CreateGoalCommentInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${root(organizationId)}/${encodeURIComponent(id)}/comments`,
            body: input,
            signal: options.signal,
          },
          goalCommentSchema
        )
      },
      update(
        organizationId: string,
        id: string,
        commentId: string,
        input: UpdateGoalCommentInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'PATCH',
            path: `${root(organizationId)}/${encodeURIComponent(id)}/comments/${encodeURIComponent(commentId)}`,
            body: input,
            signal: options.signal,
          },
          goalCommentSchema
        )
      },
      delete(
        organizationId: string,
        id: string,
        commentId: string,
        actorUserId: string,
        options: RequestOptions = {}
      ) {
        const query = new URLSearchParams({ actorUserId })
        return request(
          runtime,
          {
            method: 'DELETE',
            path: `${root(organizationId)}/${encodeURIComponent(id)}/comments/${encodeURIComponent(commentId)}?${query.toString()}`,
            signal: options.signal,
          },
          deletedSchema
        )
      },
    },
    events: {
      list(
        organizationId: string,
        id: string,
        options: RequestOptions &
          ActivityFilterQuery & {
            limit?: number
            startingAfter?: string
          } = {}
      ) {
        const query = new URLSearchParams()
        if (options.limit) query.set('limit', String(options.limit))
        if (options.startingAfter)
          query.set('starting_after', options.startingAfter)
        appendActivityFilter(query, options)
        return request(
          runtime,
          {
            method: 'GET',
            path: `${root(organizationId)}/${encodeURIComponent(id)}/events${query.size ? `?${query}` : ''}`,
            signal: options.signal,
          },
          goalEventListSchema
        )
      },
    },
    customFields: {
      list(organizationId: string, options: RequestOptions = {}) {
        return request(
          runtime,
          {
            method: 'GET',
            path: fieldsRoot(organizationId),
            signal: options.signal,
          },
          goalCustomFieldListSchema
        )
      },
      create(
        organizationId: string,
        input: CreateGoalCustomFieldInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: fieldsRoot(organizationId),
            body: input,
            signal: options.signal,
          },
          goalCustomFieldSchema
        )
      },
      update(
        organizationId: string,
        fieldId: string,
        input: UpdateGoalCustomFieldInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'PATCH',
            path: `${fieldsRoot(organizationId)}/${encodeURIComponent(fieldId)}`,
            body: input,
            signal: options.signal,
          },
          goalCustomFieldSchema
        )
      },
      delete(
        organizationId: string,
        fieldId: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'DELETE',
            path: `${fieldsRoot(organizationId)}/${encodeURIComponent(fieldId)}`,
            signal: options.signal,
          },
          deletedSchema
        )
      },
      values: {
        list(organizationId: string, id: string, options: RequestOptions = {}) {
          return request(
            runtime,
            {
              method: 'GET',
              path: `${root(organizationId)}/${encodeURIComponent(id)}/custom-field-values`,
              signal: options.signal,
            },
            goalCustomFieldValueListSchema
          )
        },
        set(
          organizationId: string,
          id: string,
          input: SetGoalCustomFieldsInput,
          options: RequestOptions = {}
        ) {
          return request(
            runtime,
            {
              method: 'PUT',
              path: `${root(organizationId)}/${encodeURIComponent(id)}/custom-field-values`,
              body: input,
              signal: options.signal,
            },
            goalCustomFieldValueListSchema
          )
        },
      },
    },
    clone(
      organizationId: string,
      id: string,
      input: CloneGoalInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/${encodeURIComponent(id)}/clone`,
          body: input,
          signal: options.signal,
        },
        goalDetailSchema
      )
    },
  }
}
