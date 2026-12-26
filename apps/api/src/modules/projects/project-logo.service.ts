import {
  projectLogoContentTypeSchema,
  storedProjectIdentitySchema,
  type ProjectLogoUpload,
} from '@876/projects/project-identity'
import { getError } from '../../http/errors.js'
import {
  readProjectLogoBytes,
  uploadProjectLogo,
  type ProjectLogoOwner,
} from '../record-attachments/index.js'
import {
  isEffectiveAdmin,
  isPlainService,
  type KnowledgeActor,
} from '../software/project-access.js'
import { decodeProjectLogo } from './project-logo.image.js'
import type { ProjectRow } from './projects.serializers.js'
import type { ServiceResult } from './projects.service.js'

export function projectLogoEditor(
  actor: KnowledgeActor | undefined,
  project: Pick<ProjectRow, 'leadUserId' | 'leadMembershipId'>
): boolean {
  if (!actor || actor.denied || actor.operatorRead) return false
  if (isPlainService(actor)) return true
  const person = actor.kind === 'agent' ? actor.launcher : actor
  if (!person || person.denied) return false
  const userId = person.userId ?? person.attestedUserId
  return (
    isEffectiveAdmin(person) ||
    (Boolean(userId) && userId === project.leadUserId) ||
    (Boolean(person.membershipId) &&
      person.membershipId === project.leadMembershipId)
  )
}

export async function stageProjectLogo(
  owner: ProjectLogoOwner,
  logo: ProjectLogoUpload
): Promise<ServiceResult<string>> {
  const image = decodeProjectLogo(logo)
  if (!image.bytes)
    return {
      data: null,
      error: getError('projects/invalid-project-logo', {
        message: image.error,
        param: 'logo',
      }),
    }
  const fileId = await uploadProjectLogo(
    owner,
    image.bytes,
    logo.contentType,
    image.fileName
  )
  return typeof fileId === 'string'
    ? { data: fileId, error: null }
    : {
        data: null,
        error: getError('projects/project-logo-unavailable', fileId),
      }
}

export async function readProjectLogo(
  owner: ProjectLogoOwner,
  project: Pick<ProjectRow, 'manualIdentity'>,
  fileId: string
): Promise<ServiceResult<{ bytes: Buffer; contentType: string }>> {
  const parsed = storedProjectIdentitySchema.safeParse(project.manualIdentity)
  if (parsed.data?.imageFileId === fileId) {
    const logo = await readProjectLogoBytes(owner, fileId)
    if (
      logo &&
      projectLogoContentTypeSchema.safeParse(logo.contentType).success
    )
      return { data: logo, error: null }
  }
  return { data: null, error: getError('projects/project-not-found') }
}
