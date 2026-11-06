import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import type { SoftwareEntityInput } from '@876/projects'

type Context = { params: Promise<{ projectId: string; entityRef: string }> }

export async function GET(_request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response
  const { projectId, entityRef } = await params
  const result = await projects.software.detail(
    auth.orgId,
    projectId,
    entityRef
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}

export async function PATCH(request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const { projectId, entityRef } = await params
  const body = (await request
    .json()
    .catch(() => null)) as Partial<SoftwareEntityInput> | null
  if (!body) {
    return apiJson({ error: 'Body is required' }, { status: 422 })
  }
  // Retrieve existing to merge
  const existing = await projects.software.retrieve(
    auth.orgId,
    projectId,
    entityRef
  )
  if (existing.error || !existing.data) {
    return projectsFailure(
      existing.error ?? {
        code: 'projects/software-entity-not-found',
        message: 'Entity not found',
      }
    )
  }
  const merged: SoftwareEntityInput = {
    key: existing.data.key,
    name: body.name ?? existing.data.name,
    aliases: existing.data.aliases,
    kind: body.kind ?? existing.data.kind,
    profile: existing.data.profile,
    summary: body.summary !== undefined ? body.summary : existing.data.summary,
    lifecycle: (body.lifecycle ?? existing.data.lifecycle) as
      'planned' | 'active' | 'deprecated' | 'removed',
    docDepth: existing.data.docDepth,
    verificationState: (body.verificationState ??
      existing.data.verificationState) as any,
    evidenceSource: (body.evidenceSource ??
      existing.data.evidenceSource) as any,
    confidence: (body.confidence ?? existing.data.confidence) as any,
    clientVisible: existing.data.clientVisible,
    expectedRevision: existing.data.revision,
  }
  const result = await projects.software.upsert(auth.orgId, projectId, merged)
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}

export async function DELETE(_request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const { projectId, entityRef } = await params
  const existing = await projects.software.retrieve(
    auth.orgId,
    projectId,
    entityRef
  )
  if (existing.error || !existing.data) {
    return projectsFailure(
      existing.error ?? {
        code: 'projects/software-entity-not-found',
        message: 'Entity not found',
      }
    )
  }
  // Archive entity
  const result = await projects.software.upsert(auth.orgId, projectId, {
    key: existing.data.key,
    name: existing.data.name,
    aliases: existing.data.aliases,
    kind: existing.data.kind,
    profile: existing.data.profile,
    summary: existing.data.summary,
    lifecycle: 'removed',
    docDepth: existing.data.docDepth,
    verificationState: existing.data.verificationState,
    evidenceSource: existing.data.evidenceSource,
    confidence: existing.data.confidence,
    clientVisible: existing.data.clientVisible,
    expectedRevision: existing.data.revision,
  })
  if (result.error) return projectsFailure(result.error)
  return apiJson({ success: true })
}
