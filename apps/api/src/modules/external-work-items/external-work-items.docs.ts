import { z } from 'zod'
import {
  externalWorkItemLinkSchema,
  externalWorkItemListSchema,
  githubPublicationInputSchema,
  githubPublishInputSchema,
  githubLinkInputSchema,
  githubUpdateInputSchema,
  githubPreviewSchema,
  githubPublicationResultSchema,
  githubIssueGetSchema,
  githubUpdateResultSchema,
  githubProjectConfigSchema,
  githubConfigInputSchema,
  githubRepositoryInputSchema,
  githubRepositoryConnectionSchema,
} from '@876/projects/external-work-items'
const errorSchema = z.object({
  data: z.null(),
  error: z.object({ code: z.string(), message: z.string() }),
})
const envelope = (data: z.ZodType) => z.object({ data, error: z.null() })
const base = '/v1/organizations/{organizationId}'
const issue = `${base}/issues/{issueRef}`
function operation(
  summary: string,
  response: z.ZodType,
  body?: z.ZodType,
  operator = false
) {
  return {
    summary,
    security: operator
      ? [{ serviceToken: [] }]
      : [{ serviceToken: [] }, { userSession: [] }],
    ...(body
      ? {
          requestBody: {
            required: true,
            content: { 'application/json': { schema: z.toJSONSchema(body) } },
          },
        }
      : {}),
    responses: {
      '200': {
        description: 'Success; publication/link also return 201.',
        content: {
          'application/json': { schema: z.toJSONSchema(envelope(response)) },
        },
      },
      default: {
        description:
          'Stable Projects domain error; no credential or raw provider details.',
        content: {
          'application/json': { schema: z.toJSONSchema(errorSchema) },
        },
      },
    },
  }
}
const paths = {
  [`${issue}/external-work-items`]: {
    get: operation(
      'List external relationships; Projects remains authoritative.',
      externalWorkItemListSchema
    ),
  },
  [`${issue}/github/preview`]: {
    post: operation(
      'Read-only reviewed formal preview, including open/closed duplicate candidates.',
      githubPreviewSchema,
      githubPublicationInputSchema
    ),
  },
  [`${issue}/github/publish`]: {
    post: operation(
      'Deliberately publish; recover existing remote identity before retry.',
      githubPublicationResultSchema,
      githubPublishInputSchema
    ),
  },
  [`${issue}/github/link`]: {
    post: operation(
      'Fetch and link an existing authorized GitHub issue.',
      externalWorkItemLinkSchema,
      githubLinkInputSchema
    ),
  },
  [`${issue}/github/{id}`]: {
    get: operation(
      'Read internal work item, external issue and mapping independently.',
      githubIssueGetSchema
    ),
    patch: operation(
      'Explicit formal update protected by remote hash and overwrite approval.',
      githubUpdateResultSchema,
      githubUpdateInputSchema
    ),
    delete: operation(
      'Unlink only; no remote edit, close or deletion.',
      z.object({
        object: z.literal('external-work-item-link'),
        id: z.string(),
        deleted: z.literal(true),
      }),
      z.object({ actorUserId: z.string().optional() })
    ),
  },
  [`${issue}/github/{id}/refresh`]: {
    post: operation(
      'Refresh local snapshot only; requires write access.',
      externalWorkItemLinkSchema,
      z.object({ actorUserId: z.string().optional() })
    ),
  },
  [`${base}/projects/{projectId}/github`]: {
    get: operation(
      'Read publication policy and mappings.',
      githubProjectConfigSchema
    ),
    put: operation(
      'Configure selective publication for a project.',
      githubProjectConfigSchema,
      githubConfigInputSchema,
      true
    ),
  },
  [`${base}/repositories/{repositoryId}/github`]: {
    put: operation(
      'Connect a repository to a workspace-registered GitHub App installation.',
      githubRepositoryConnectionSchema,
      githubRepositoryInputSchema,
      true
    ),
  },
}
for (const [path, item] of Object.entries(paths)) {
  Object.assign(item, {
    parameters: [...path.matchAll(/\{(\w+)\}/g)].map((match) => ({
      name: match[1],
      in: 'path',
      required: true,
      schema: { type: 'string' },
    })),
  })
}
export const externalWorkItemsOpenApi = {
  openapi: '3.1.0',
  info: { title: '876 Projects formal external tracking', version: '1' },
  components: {
    securitySchemes: {
      serviceToken: {
        type: 'apiKey',
        in: 'header',
        name: 'x-876-service-token',
      },
      userSession: { type: 'http', scheme: 'bearer' },
    },
  },
  paths,
}
