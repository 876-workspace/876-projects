import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import {
  planArtifactCreateSchema,
  planArtifactUploadOpenSchema,
  planArtifactVersionCreateSchema,
} from '@876/projects/contracts'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'

type ProjectParams = { params: Promise<{ projectId: string }> }
type ArtifactParams = {
  params: Promise<{ projectId: string; artifactRef: string }>
}
type VersionParams = {
  params: Promise<{ projectId: string; artifactRef: string; version: string }>
}

function invalid(message: string) {
  return apiJson({ error: message }, { status: 422 })
}

function forbiddenAuthor(value: Record<string, unknown>) {
  return (
    value.authorUserId !== undefined || value.authorExecutionId !== undefined
  )
}

export async function createArtifactRoute(
  request: Request,
  context: ProjectParams
) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const raw = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null
  const parsed = planArtifactCreateSchema.safeParse(raw)
  if (!parsed.success || (raw && forbiddenAuthor(raw)))
    return invalid('Enter a valid artifact.')
  const { projectId } = await context.params
  const result = await projects.planArtifacts.create(auth.orgId, projectId, {
    ...parsed.data,
    authorUserId: auth.userId,
  })
  return apiJson(result, {
    status: result.error ? projectsErrorStatus(result.error.code) : 201,
  })
}

export async function listArtifactsRoute(
  request: Request,
  context: ProjectParams
) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response
  const { projectId } = await context.params
  const url = new URL(request.url)
  const limit = url.searchParams.get('limit')
  const starting_after = url.searchParams.get('starting_after')
  const parsedLimit = limit === null ? undefined : Number.parseInt(limit, 10)
  if (
    (limit !== null &&
      (Number.isNaN(parsedLimit) ||
        (parsedLimit as number) < 1 ||
        (parsedLimit as number) > 100)) ||
    starting_after === ''
  )
    return invalid('Enter a valid artifact list query.')
  const result = await projects.planArtifacts.list(auth.orgId, projectId, {
    ...(parsedLimit === undefined ? {} : { limit: parsedLimit }),
    ...(starting_after ? { starting_after } : {}),
  })
  return apiJson(result, {
    status: result.error ? projectsErrorStatus(result.error.code) : 200,
  })
}

export async function retrieveArtifactRoute(
  _request: Request,
  context: ArtifactParams
) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response
  const { projectId, artifactRef } = await context.params
  const result = await projects.planArtifacts.retrieve(
    auth.orgId,
    projectId,
    artifactRef
  )
  return apiJson(result, {
    status: result.error ? projectsErrorStatus(result.error.code) : 200,
  })
}

export async function openArtifactUploadRoute(
  request: Request,
  context: ArtifactParams
) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const parsed = planArtifactUploadOpenSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!parsed.success) return invalid('Enter a valid artifact upload.')
  const { projectId, artifactRef } = await context.params
  const result = await projects.planArtifacts.openUpload(
    auth.orgId,
    projectId,
    artifactRef,
    parsed.data,
    auth.userId
  )
  return apiJson(result, {
    status: result.error ? projectsErrorStatus(result.error.code) : 201,
  })
}

export async function publishArtifactVersionRoute(
  request: Request,
  context: ArtifactParams
) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const raw = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null
  const parsed = planArtifactVersionCreateSchema.safeParse(raw)
  if (!parsed.success || (raw && forbiddenAuthor(raw)))
    return invalid('Enter a valid artifact version.')
  const { projectId, artifactRef } = await context.params
  const result = await projects.planArtifacts.publishVersion(
    auth.orgId,
    projectId,
    artifactRef,
    { ...parsed.data, authorUserId: auth.userId }
  )
  return apiJson(result, {
    status: result.error ? projectsErrorStatus(result.error.code) : 201,
  })
}

export async function resolveArtifactVersionRoute(
  _request: Request,
  context: VersionParams
) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response
  const { projectId, artifactRef, version } = await context.params
  if (!/^\d+$/.test(version)) return invalid('Enter a valid version.')
  const result = await projects.planArtifacts.resolve(
    auth.orgId,
    projectId,
    artifactRef,
    Number(version)
  )
  return apiJson(result, {
    status: result.error ? projectsErrorStatus(result.error.code) : 200,
  })
}

export async function artifactContentRoute(
  _request: Request,
  context: VersionParams
) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response
  const { projectId, artifactRef, version } = await context.params
  if (!/^\d+$/.test(version)) return invalid('Enter a valid version.')
  const result = await projects.planArtifacts.readContent(
    auth.orgId,
    projectId,
    artifactRef,
    Number(version),
    auth.userId
  )
  if (result.error || !result.data)
    return apiJson(
      { data: null, error: result.error },
      { status: projectsErrorStatus(result.error?.code ?? '') }
    )
  return new Response(result.data.bytes as BodyInit, {
    status: 200,
    headers: {
      'content-type': result.data.contentType,
      'content-security-policy': result.data.contentSecurityPolicy,
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      'cache-control': 'private, no-store',
    },
  })
}

export async function revokeArtifactRoute(
  _request: Request,
  context: ArtifactParams
) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const { projectId, artifactRef } = await context.params
  const result = await projects.planArtifacts.revoke(
    auth.orgId,
    projectId,
    artifactRef
  )
  return apiJson(result, {
    status: result.error ? projectsErrorStatus(result.error.code) : 200,
  })
}

export async function destroyArtifactRoute(
  _request: Request,
  context: ArtifactParams
) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const { projectId, artifactRef } = await context.params
  const result = await projects.planArtifacts.destroy(
    auth.orgId,
    projectId,
    artifactRef
  )
  return apiJson(result, {
    status: result.error ? projectsErrorStatus(result.error.code) : 200,
  })
}
