import { RECORD_ATTACHMENT_SOURCE_APP_ID } from '@876/projects/contracts'
import { PROJECT_LOGO_MAX_BYTES } from '@876/projects/project-identity'
import { getLogger } from '../../platform/logger.js'
import { providers } from '../../providers/index.js'
import { createAttachmentStorage } from './record-attachments.storage.js'

export type ProjectLogoOwner = {
  organizationId: string
  projectId: string
  actorUserId: string | null
}

const relation = 'logo'

function caller(owner: ProjectLogoOwner) {
  return {
    sourceAppId: RECORD_ATTACHMENT_SOURCE_APP_ID,
    actorOrgId: owner.organizationId,
    actorUserId: owner.actorUserId ?? 'system',
  }
}

export async function uploadProjectLogo(
  owner: ProjectLogoOwner,
  bytes: Buffer,
  contentType: string,
  fileName: string
): Promise<string | { message: string }> {
  let fileId: string | undefined
  let linked = false
  let stage = 'starting the upload'
  try {
    const storage = providers.storage.createClient()
    const actor = caller(owner)
    const started = await storage.uploads.create({
      route_key: 'projects.projectLogo',
      owner_type: 'organization',
      owner_id: owner.organizationId,
      actor_user_id: actor.actorUserId,
      source_app_id: actor.sourceAppId,
      file_name: fileName,
      content_type: contentType,
      size_bytes: bytes.byteLength,
    })
    if (started.error || !started.data) {
      if (started.error?.code === 'storage/route-not-found')
        return {
          message: 'Enable the projects.projectLogo upload route in Storage.',
        }
      return { message: 'Storage could not start the project logo upload.' }
    }
    const session = started.data
    fileId = session.file_id
    const body = new Uint8Array(bytes)
    if (session.upload_body !== 'raw')
      return { message: 'The project logo upload requires a raw upload URL.' }
    stage = 'uploading the image'
    const uploaded = await fetch(session.upload_url, {
      method: session.method,
      headers: session.headers,
      body,
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    })
    if (!uploaded.ok)
      return {
        message: `Project logo upload failed (HTTP ${uploaded.status}).`,
      }
    stage = 'confirming the upload'
    const completed = await storage.uploads.complete(session.id)
    if (
      completed.error ||
      completed.data.id !== fileId ||
      completed.data.status !== 'ready' ||
      completed.data.content_type !== contentType ||
      completed.data.size_bytes !== bytes.byteLength
    )
      return { message: 'Storage could not verify the uploaded project logo.' }
    stage = 'linking the logo to the project'
    const link = await storage.resourceLinks.create(
      {
        file_id: fileId,
        app_id: actor.sourceAppId,
        resource_type: 'project',
        resource_id: owner.projectId,
        relation,
        owner_type: 'organization',
        owner_id: owner.organizationId,
        actor_user_id: actor.actorUserId,
      },
      actor
    )
    if (link.error)
      return {
        message: 'Storage could not link the uploaded logo to the project.',
      }
    linked = true
    return fileId
  } catch {
    return { message: `Project logo storage failed while ${stage}.` }
  } finally {
    if (fileId && !linked) await retireProjectLogo(owner, fileId)
  }
}

export async function retireProjectLogo(
  owner: ProjectLogoOwner,
  fileId: string
) {
  try {
    const storage = providers.storage.createClient()
    const actor = caller(owner)
    const result = await storage.files.delete(fileId, actor)
    if (!result.error || result.error.code === 'storage/file-not-found') return
  } catch {
    // Keep the project update even if Storage cleanup needs a retry.
  }
  getLogger('project-logo').warn({ fileId }, 'Could not retire project logo')
}

export async function readProjectLogoBytes(
  owner: ProjectLogoOwner,
  fileId: string
) {
  const storage = createAttachmentStorage()
  const input = { ...owner, fileId }
  const file = await storage.retrieveFile(input)
  if (
    file.error ||
    file.data.status !== 'ready' ||
    file.data.sizeBytes > PROJECT_LOGO_MAX_BYTES
  )
    return null
  const result = await storage.readBytes(input)
  if (result.error || result.data.byteLength !== file.data.sizeBytes)
    return null
  return { bytes: result.data, contentType: file.data.contentType }
}
