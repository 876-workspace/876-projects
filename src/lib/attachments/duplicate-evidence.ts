import 'server-only'

import { attachmentCaller } from '@/lib/attachments'
import { storage } from '@/lib/clients/storage'
import { PROJECTS_APP_SLUG } from '@/lib/projects-app'
import { ATTACHMENT_RELATION } from '@/types/attachments'

export async function issueStorageFiles(
  actor: { orgId: string; userId: string },
  issueId: string
) {
  const result = await storage.resourceLinks.list(
    {
      app_id: PROJECTS_APP_SLUG,
      resource_type: 'issue',
      resource_id: issueId,
      relation: ATTACHMENT_RELATION,
    },
    attachmentCaller(actor)
  )
  return result.data?.data
    ? new Set(
        result.data.data
          .filter(
            (link) =>
              link.resource_id === issueId &&
              link.resource_type === 'issue' &&
              link.app_id === PROJECTS_APP_SLUG &&
              link.relation === ATTACHMENT_RELATION
          )
          .map((link) => link.file_id)
      )
    : null
}
