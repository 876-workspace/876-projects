import { z } from 'zod'
import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import type { RequestOptions } from '../types.js'
import {
  guidanceArtifactSchema,
  guidanceRevisionSchema,
  guidanceResolveResultSchema,
  guidanceVersionSchema,
  instructionArchiveResultSchema,
  guidanceForRepositoryResultSchema,
  guidanceProposeUpstreamResultSchema,
  standardsCheckResultSchema,
  type GuidanceResolveInput,
  type GuidanceArtifact,
  type GuidanceArtifactInput,
  type GuidancePatchApplicabilityInput,
  type GuidanceRevisionInput,
  type InstructionArchiveInput,
  type GuidanceProposeUpstreamInput,
  type StandardsCheckInput,
} from '../types/guidance.js'
import {
  guidanceDeliverResultSchema,
  type GuidanceDeliverInput,
} from '../guidance/delivery.js'

type GuidanceAdminScope = {
  scopeType: GuidanceArtifact['scopeType']
  scopeId?: string
}

export function createGuidanceResource(runtime: Runtime) {
  const root = (org: string) => `/v1/organizations/${encodeURIComponent(org)}`
  return {
    resolve(
      org: string,
      input: Partial<GuidanceResolveInput>,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(org)}/guidance/resolve`,
          body: input,
          signal: options.signal,
        },
        guidanceResolveResultSchema
      )
    },
    deliver(
      org: string,
      input: Omit<GuidanceDeliverInput, 'channel'> & {
        channel?: GuidanceDeliverInput['channel']
      },
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(org)}/guidance/cards/deliver`,
          body: input,
          signal: options.signal,
        },
        guidanceDeliverResultSchema
      )
    },
    retrieve(
      org: string,
      slug: string,
      lookup: {
        revision?: number
        revisionId?: string
        channel?: 'stable' | 'canary'
        projectId?: string
      } = {},
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(org)}/guidance/${encodeURIComponent(slug)}`,
          query: lookup,
          signal: options.signal,
        },
        z.object({
          artifact: guidanceArtifactSchema,
          revision: guidanceRevisionSchema,
        })
      )
    },
    version(
      org: string,
      lookup: {
        channel?: 'stable' | 'canary'
      } = {},
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(org)}/guidance/version`,
          query: lookup,
          signal: options.signal,
        },
        guidanceVersionSchema
      )
    },
    archiveInstructions(
      org: string,
      projectId: string,
      body: InstructionArchiveInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(org)}/guidance/instruction-archive/${encodeURIComponent(projectId)}`,
          body,
          signal: options.signal,
        },
        instructionArchiveResultSchema
      )
    },
    promote(org: string, guidanceId: string, options: RequestOptions = {}) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(org)}/guidance/${encodeURIComponent(guidanceId)}/promote`,
          signal: options.signal,
        },
        z.object({
          artifact: guidanceArtifactSchema,
          revision: guidanceRevisionSchema,
        })
      )
    },
    patchApplicability(
      org: string,
      guidanceId: string,
      body: GuidancePatchApplicabilityInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: `${root(org)}/guidance/${encodeURIComponent(guidanceId)}/applicability`,
          body,
          signal: options.signal,
        },
        z.object({
          drift: z.boolean(),
          revision: guidanceRevisionSchema.nullable(),
        })
      )
    },
    assignProjects(
      org: string,
      guidanceId: string,
      projectIds: string[],
      options: RequestOptions = {}
    ) {
      return this.patchApplicability(
        org,
        guidanceId,
        { projects: projectIds },
        options
      )
    },
    assignRepositories(
      org: string,
      guidanceId: string,
      repositoryIds: string[],
      options: RequestOptions = {}
    ) {
      return this.patchApplicability(
        org,
        guidanceId,
        { repositories: repositoryIds },
        options
      )
    },
    forRepository(
      org: string,
      input: {
        repository: string
        channel?: 'stable' | 'canary'
      },
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(org)}/guidance/for-repository`,
          query: {
            repository: input.repository,
            ...(input.channel ? { channel: input.channel } : {}),
          },
          signal: options.signal,
        },
        guidanceForRepositoryResultSchema
      )
    },
    proposeUpstream(
      org: string,
      guidanceId: string,
      input: GuidanceProposeUpstreamInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(org)}/guidance/${encodeURIComponent(guidanceId)}/proposals`,
          body: input,
          signal: options.signal,
        },
        guidanceProposeUpstreamResultSchema
      )
    },
    recordStandardsCheck(
      org: string,
      repositoryId: string,
      input: StandardsCheckInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(org)}/repositories/${encodeURIComponent(repositoryId)}/standards-checks`,
          body: input,
          signal: options.signal,
        },
        standardsCheckResultSchema
      )
    },
  }
}
export function createGuidanceAdminResource(runtime: Runtime) {
  const root = (org: string) =>
    `/v1/organizations/${encodeURIComponent(org)}/guidance-admin`
  return {
    list(org: string) {
      return request(
        runtime,
        { method: 'GET', path: root(org) },
        z.array(guidanceArtifactSchema)
      )
    },
    retrieve(org: string, slug: string, scope?: GuidanceAdminScope) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(org)}/${encodeURIComponent(slug)}`,
          query: scope,
        },
        z.object({
          artifact: guidanceArtifactSchema,
          revisions: z.array(guidanceRevisionSchema),
          audit: z.array(
            z.object({
              action: z.string(),
              revisionId: z.string().nullable(),
              actorId: z.string(),
              serviceAppId: z.string().nullable().optional(),
              operatorId: z.string().nullable().optional(),
              operatorName: z.string().nullable().optional(),
              createdAt: z.number(),
            })
          ),
        })
      )
    },
    revision(org: string, revisionId: string, slug?: string) {
      const path = slug
        ? `${root(org)}/${encodeURIComponent(slug)}/revisions/${encodeURIComponent(revisionId)}`
        : `${root(org)}/revisions/${encodeURIComponent(revisionId)}`
      return request(
        runtime,
        { method: 'GET', path },
        z.object({
          artifact: guidanceArtifactSchema,
          revision: guidanceRevisionSchema,
        })
      )
    },
    create(org: string, input: GuidanceArtifactInput) {
      return request(
        runtime,
        { method: 'POST', path: root(org), body: input },
        guidanceArtifactSchema
      )
    },
    draft(
      org: string,
      slug: string,
      input: GuidanceRevisionInput,
      scope?: GuidanceAdminScope
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(org)}/${encodeURIComponent(slug)}/revisions`,
          query: scope,
          body: input,
        },
        z.object({
          drift: z.boolean(),
          revision: guidanceRevisionSchema.nullable(),
        })
      )
    },
    release(
      org: string,
      slug: string,
      input: {
        action: 'publish-canary' | 'promote-stable' | 'rollback' | 'retire'
        revisionId: string | null
        expectedRevisionId: string | null
      },
      scope?: GuidanceAdminScope
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(org)}/${encodeURIComponent(slug)}/releases`,
          query: scope,
          body: input,
        },
        guidanceArtifactSchema
      )
    },
  }
}
