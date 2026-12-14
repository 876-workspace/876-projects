import 'server-only'
import {
  duplicateEvidenceApplySchema,
  duplicateEvidencePreviewInputSchema,
  type DuplicateEvidenceResult,
} from '@876/projects/contracts'
import { apiJson } from '@876/projects/shared/core/api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { projects } from '@/lib/clients/projects'
import { storage } from '@/lib/clients/storage'
import { attachmentCaller } from '@/lib/attachments'
import { issueStorageFiles } from '@/lib/attachments/duplicate-evidence'

type Context = { params: Promise<{ issueRef: string }> }

const failure = (error: { code: string; message: string } | null | undefined) =>
  apiJson(
    { error: error?.message ?? 'Duplicate evidence is unavailable.' },
    { status: projectsErrorStatus(error?.code ?? '') }
  )

export async function POST(request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'issues',
    permission: 'issues.edit',
  })
  if (auth.response) return auth.response
  const { issueRef } = await params
  const parsed = duplicateEvidencePreviewInputSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!parsed.success)
    return apiJson({ error: 'Choose a canonical Issue.' }, { status: 422 })
  const preview = await projects.issues.previewDuplicateEvidence(
    auth.orgId,
    issueRef,
    parsed.data.canonicalIssueRef
  )
  if (!preview.data) return failure(preview.error)
  if (!preview.data.canConsolidate) return apiJson({ data: preview.data })
  const [source, target] = await Promise.all([
    issueStorageFiles(auth, preview.data.duplicateId),
    issueStorageFiles(auth, preview.data.canonicalId),
  ])
  const filesAvailable = source !== null && target !== null
  const files = filesAvailable
    ? await Promise.all(
        [...source]
          .filter((id) => !target.has(id))
          .slice(0, 50)
          .map(async (referenceId) => {
            const file = await storage.files.retrieve(
              referenceId,
              attachmentCaller(auth)
            )
            return file.data && !file.error
              ? {
                  kind: 'storage-file' as const,
                  referenceId,
                  name: file.data.original_name,
                }
              : null
          })
      )
    : []
  return apiJson({
    data: {
      ...preview.data,
      items: [...files.filter((file) => file !== null), ...preview.data.items],
      filesAvailable,
    },
  })
}

export async function PATCH(request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'issues',
    permission: 'issues.edit',
  })
  if (auth.response) return auth.response
  const { issueRef } = await params
  const parsed = duplicateEvidenceApplySchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!parsed.success)
    return apiJson(
      { error: 'Select valid evidence to bring forward.' },
      { status: 422 }
    )
  const input = parsed.data
  const preview = await projects.issues.previewDuplicateEvidence(
    auth.orgId,
    issueRef,
    input.canonicalIssueRef
  )
  if (!preview.data) return failure(preview.error)
  if (!preview.data.canConsolidate || !preview.data.marked)
    return apiJson(
      {
        error:
          'Confirm the duplicate relationship and a shared evidence scope first.',
      },
      { status: 409 }
    )

  const attachmentIds = input.selection.filter(
    (item) => item.kind === 'storage-file'
  )
  const selection = input.selection.filter(
    (item) => item.kind !== 'storage-file'
  )
  const skipped: DuplicateEvidenceResult['skipped'] = []
  let alreadyPresent = 0
  if (attachmentIds.length) {
    const [source, target] = await Promise.all([
      issueStorageFiles(auth, preview.data.duplicateId),
      issueStorageFiles(auth, preview.data.canonicalId),
    ])
    for (const item of attachmentIds) {
      if (!source || !target || !source.has(item.referenceId)) {
        skipped.push({ ...item, reason: 'The source file is unavailable.' })
        continue
      }
      if (target.has(item.referenceId)) {
        alreadyPresent += 1
        continue
      }
      const file = await storage.files.retrieve(
        item.referenceId,
        attachmentCaller(auth)
      )
      if (!file.data || file.error)
        skipped.push({
          ...item,
          reason: 'You no longer have access to the source file.',
        })
      else selection.push(item)
    }
  }

  const result = selection.length
    ? await projects.issues.consolidateDuplicateEvidence(auth.orgId, issueRef, {
        ...input,
        selection,
      })
    : { data: { added: 0, alreadyPresent: 0, skipped: [] }, error: null }
  if (!result.data) return failure(result.error)
  return apiJson({
    data: {
      added: result.data.added,
      alreadyPresent: alreadyPresent + result.data.alreadyPresent,
      skipped: [...skipped, ...result.data.skipped],
    },
  })
}
