import { request } from '../request'
import type { Runtime } from '../runtime'
import {
  milestoneCommentListSchema,
  milestoneCommentSchema,
  milestoneCustomFieldListSchema,
  milestoneCustomFieldSchema,
  milestoneCustomFieldValueListSchema,
  milestoneDetailListSchema,
  milestoneDetailSchema,
  milestoneEventListSchema,
  milestoneSummarySchema,
  milestonePlanningSchema,
  milestoneWorkspaceSchema,
  milestoneSectionSchema,
  milestoneAcceptanceCriterionSchema,
  milestoneDependencySchema,
  type CreateMilestoneSectionInput,
  type UpdateMilestoneSectionInput,
  type CreateMilestoneAcceptanceCriterionInput,
  type UpdateMilestoneAcceptanceCriterionInput,
  type CreateMilestoneDependencyInput,
  type CloneMilestoneInput,
  type CreateMilestoneCommentInput,
  type CreateMilestoneCustomFieldInput,
  type CreateMilestoneWithActorInput,
  type SetMilestoneCustomFieldsInput,
  type UpdateMilestoneCommentInput,
  type UpdateMilestoneCustomFieldInput,
  type UpdateMilestoneWithActorInput,
} from '../milestone-details'
import {
  deletedSchema,
  type MilestoneListParams,
  type RequestOptions,
} from '../types'

function root(organizationId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/milestones`
}

function fieldsRoot(organizationId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/milestone-custom-fields`
}

function toQueryString(
  projectId: string,
  options: Omit<MilestoneListParams, 'projectId'>
) {
  const search = new URLSearchParams({ projectId })
  if (options.status) search.set('status', options.status)
  return `?${search.toString()}`
}

function allQueryString(status?: 'open' | 'completed' | 'canceled') {
  if (!status) return ''
  return `?${new URLSearchParams({ status }).toString()}`
}

export function createMilestonesResource(runtime: Runtime) {
  return {
    list(
      organizationId: string,
      projectId: string,
      options: Omit<MilestoneListParams, 'projectId'> & RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}${toQueryString(projectId, options)}`,
          agentSessionId: options.agentSessionId,
          signal: options.signal,
        },
        milestoneDetailListSchema
      )
    },
    listAll(
      organizationId: string,
      options: {
        status?: 'open' | 'completed' | 'canceled'
        signal?: AbortSignal
        agentSessionId?: string
      } = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/all${allQueryString(options.status)}`,
          agentSessionId: options.agentSessionId,
          signal: options.signal,
        },
        milestoneDetailListSchema
      )
    },
    create(
      organizationId: string,
      input: CreateMilestoneWithActorInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: root(organizationId),
          body: input,
          agentSessionId: options.agentSessionId,
          signal: options.signal,
        },
        milestoneDetailSchema
      )
    },
    retrieve(organizationId: string, id: string, options: RequestOptions = {}) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/${encodeURIComponent(id)}`,
          agentSessionId: options.agentSessionId,
          signal: options.signal,
        },
        milestoneDetailSchema
      )
    },
    update(
      organizationId: string,
      id: string,
      input: UpdateMilestoneWithActorInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: `${root(organizationId)}/${encodeURIComponent(id)}`,
          body: input,
          agentSessionId: options.agentSessionId,
          signal: options.signal,
        },
        milestoneDetailSchema
      )
    },
    delete(organizationId: string, id: string, options: RequestOptions = {}) {
      return request(
        runtime,
        {
          method: 'DELETE',
          path: `${root(organizationId)}/${encodeURIComponent(id)}`,
          agentSessionId: options.agentSessionId,
          signal: options.signal,
        },
        deletedSchema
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
            agentSessionId: options.agentSessionId,
            signal: options.signal,
          },
          milestoneSummarySchema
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
            agentSessionId: query.agentSessionId,
            signal: query.signal,
          },
          milestoneWorkspaceSchema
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
            agentSessionId: options.agentSessionId,
            signal: options.signal,
          },
          milestonePlanningSchema
        )
      },
      sections: {
        create(
          organizationId: string,
          id: string,
          input: CreateMilestoneSectionInput,
          options: RequestOptions = {}
        ) {
          return request(
            runtime,
            {
              method: 'POST',
              path: `${root(organizationId)}/${encodeURIComponent(id)}/sections`,
              body: input,
              agentSessionId: options.agentSessionId,
              signal: options.signal,
            },
            milestoneSectionSchema
          )
        },
        update(
          organizationId: string,
          id: string,
          sectionId: string,
          input: UpdateMilestoneSectionInput,
          options: RequestOptions = {}
        ) {
          return request(
            runtime,
            {
              method: 'PATCH',
              path: `${root(organizationId)}/${encodeURIComponent(id)}/sections/${encodeURIComponent(sectionId)}`,
              body: input,
              agentSessionId: options.agentSessionId,
              signal: options.signal,
            },
            milestoneSectionSchema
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
              agentSessionId: options.agentSessionId,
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
          input: CreateMilestoneAcceptanceCriterionInput,
          options: RequestOptions = {}
        ) {
          return request(
            runtime,
            {
              method: 'POST',
              path: `${root(organizationId)}/${encodeURIComponent(id)}/exit-criteria`,
              body: input,
              agentSessionId: options.agentSessionId,
              signal: options.signal,
            },
            milestoneAcceptanceCriterionSchema
          )
        },
        update(
          organizationId: string,
          id: string,
          criterionId: string,
          input: UpdateMilestoneAcceptanceCriterionInput,
          options: RequestOptions = {}
        ) {
          return request(
            runtime,
            {
              method: 'PATCH',
              path: `${root(organizationId)}/${encodeURIComponent(id)}/exit-criteria/${encodeURIComponent(criterionId)}`,
              body: input,
              agentSessionId: options.agentSessionId,
              signal: options.signal,
            },
            milestoneAcceptanceCriterionSchema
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
              agentSessionId: options.agentSessionId,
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
          input: CreateMilestoneDependencyInput,
          options: RequestOptions = {}
        ) {
          return request(
            runtime,
            {
              method: 'POST',
              path: `${root(organizationId)}/${encodeURIComponent(id)}/dependencies`,
              body: input,
              agentSessionId: options.agentSessionId,
              signal: options.signal,
            },
            milestoneDependencySchema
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
              agentSessionId: options.agentSessionId,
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
            agentSessionId: options.agentSessionId,
            signal: options.signal,
          },
          milestoneCommentListSchema
        )
      },
      create(
        organizationId: string,
        id: string,
        input: CreateMilestoneCommentInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${root(organizationId)}/${encodeURIComponent(id)}/comments`,
            body: input,
            agentSessionId: options.agentSessionId,
            signal: options.signal,
          },
          milestoneCommentSchema
        )
      },
      update(
        organizationId: string,
        id: string,
        commentId: string,
        input: UpdateMilestoneCommentInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'PATCH',
            path: `${root(organizationId)}/${encodeURIComponent(id)}/comments/${encodeURIComponent(commentId)}`,
            body: input,
            agentSessionId: options.agentSessionId,
            signal: options.signal,
          },
          milestoneCommentSchema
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
            agentSessionId: options.agentSessionId,
            signal: options.signal,
          },
          deletedSchema
        )
      },
    },
    events: {
      list(organizationId: string, id: string, options: RequestOptions = {}) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${root(organizationId)}/${encodeURIComponent(id)}/events`,
            agentSessionId: options.agentSessionId,
            signal: options.signal,
          },
          milestoneEventListSchema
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
            agentSessionId: options.agentSessionId,
            signal: options.signal,
          },
          milestoneCustomFieldListSchema
        )
      },
      create(
        organizationId: string,
        input: CreateMilestoneCustomFieldInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: fieldsRoot(organizationId),
            body: input,
            agentSessionId: options.agentSessionId,
            signal: options.signal,
          },
          milestoneCustomFieldSchema
        )
      },
      update(
        organizationId: string,
        fieldId: string,
        input: UpdateMilestoneCustomFieldInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'PATCH',
            path: `${fieldsRoot(organizationId)}/${encodeURIComponent(fieldId)}`,
            body: input,
            agentSessionId: options.agentSessionId,
            signal: options.signal,
          },
          milestoneCustomFieldSchema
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
            agentSessionId: options.agentSessionId,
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
              agentSessionId: options.agentSessionId,
              signal: options.signal,
            },
            milestoneCustomFieldValueListSchema
          )
        },
        set(
          organizationId: string,
          id: string,
          input: SetMilestoneCustomFieldsInput,
          options: RequestOptions = {}
        ) {
          return request(
            runtime,
            {
              method: 'PUT',
              path: `${root(organizationId)}/${encodeURIComponent(id)}/custom-field-values`,
              body: input,
              agentSessionId: options.agentSessionId,
              signal: options.signal,
            },
            milestoneCustomFieldValueListSchema
          )
        },
      },
    },
    clone(
      organizationId: string,
      id: string,
      input: CloneMilestoneInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/${encodeURIComponent(id)}/clone`,
          body: input,
          agentSessionId: options.agentSessionId,
          signal: options.signal,
        },
        milestoneDetailSchema
      )
    },
  }
}
