import type { Request, Response } from 'express'

import { viewerFrom } from '../coordination/coordination.controller.js'
import { attestedRoleKeys } from '../custom-modules/module-access.js'
import { getRequestProjectAccessScope } from '../software/project-access.js'
import type { ListViewer } from './list-views.access.js'

/**
 * The caller as saved views see them. The router attaches the project access
 * scope first, so a private project's views stay hidden.
 */
export function listViewerFrom(req: Request, res: Response): ListViewer {
  const scope = getRequestProjectAccessScope(res)
  return {
    ...viewerFrom(req, res),
    readableProjectIds: scope && !scope.unrestricted ? scope.readableIds : null,
    roleKeys: attestedRoleKeys(req, res),
  }
}
