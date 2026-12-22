import { Router, type Request, type Response } from 'express'
import { z } from 'zod'
import {
  issueDraftFieldsSchema,
  type IssueDraftFields,
} from '@876/projects/contracts'
import { sendProjectsError, sendProjectsResult } from '../../http/result.js'
import {
  getSessionPrincipal,
  requireInternalKeyOrSession,
} from '../../http/session-auth.js'
import { resolveTenant } from '../tenants/index.js'
import { retrieveIssueTemplate } from '../templates/index.js'
import {
  canBulkEditIssue,
  resolveIssueTeamIdentity,
} from './issue-team-authorization.js'
import * as drafts from './issue-drafts.repository.js'

const scope = z.object({ organizationId: z.string().trim().min(1) })
const revisionSchema = z.number().int().positive()
const updateSchema = z.strictObject({
  revision: revisionSchema,
  fields: issueDraftFieldsSchema,
})
const paramsSchema = scope.extend({ draftId: z.uuid() })

async function owner(req: Request, res: Response) {
  const { organizationId } = scope.parse(req.params)
  const principal = getSessionPrincipal(res)
  if (!principal) {
    sendProjectsError(res, 'projects/unauthorized')
    return null
  }
  if (
    principal.organizationId !== organizationId ||
    !principal.permissions.includes('issues.create')
  ) {
    sendProjectsError(res, 'projects/forbidden')
    return null
  }
  const tenant = await resolveTenant(organizationId)
  if (!tenant) {
    sendProjectsError(res, 'projects/tenant-not-found')
    return null
  }
  return { tenantId: tenant.id, ownerUserId: principal.userId }
}

async function authorizedFields(
  req: Request,
  res: Response,
  fields: IssueDraftFields,
  actor: { tenantId: string; ownerUserId: string }
) {
  const identity = await resolveIssueTeamIdentity(req, res)
  if (
    identity?.userId !== actor.ownerUserId ||
    identity.tenantId !== actor.tenantId ||
    !(await canBulkEditIssue(identity, fields))
  )
    return false
  if (!fields.templateId) return true
  const { data: template } = await retrieveIssueTemplate(
    scope.parse(req.params).organizationId,
    fields.templateId
  )
  return Boolean(
    template && (!template.teamId || template.teamId === fields.teamId)
  )
}

function serializeDraft(
  row: NonNullable<Awaited<ReturnType<typeof drafts.findDraft>>>
) {
  return {
    id: row.id,
    revision: row.revision,
    updatedAt: Number(row.updatedAt),
    fields: issueDraftFieldsSchema.parse(row.fields),
  }
}

export function createIssueDraftsRouter() {
  const router = Router({ mergeParams: true })
  router.use(
    requireInternalKeyOrSession({
      module: 'issues',
      permission: 'issues.create',
    })
  )

  router.get('/', async (req, res) => {
    const actor = await owner(req, res)
    if (!actor) return
    const { after } = z
      .strictObject({ after: z.uuid().optional() })
      .parse(req.query)
    const rows = await drafts.listDrafts(actor, after)
    if (!rows) return sendProjectsError(res, 'projects/issue-draft-not-found')
    const items = rows.slice(0, 25).map((row) => {
      const { id, revision, updatedAt, fields } = serializeDraft(row)
      return { id, revision, updatedAt, title: fields.title }
    })
    return sendProjectsResult(res, {
      data: { items, next: rows.length > 25 ? items.at(-1)!.id : null },
      error: null,
    })
  })

  router.post('/', async (req, res) => {
    const actor = await owner(req, res)
    if (!actor) return
    const fields = issueDraftFieldsSchema.parse(req.body)
    if (!(await authorizedFields(req, res, fields, actor)))
      return sendProjectsError(res, 'projects/forbidden')
    const row = await drafts.createDraft(actor, fields)
    return sendProjectsResult(
      res,
      { data: serializeDraft(row), error: null },
      201
    )
  })

  router.get('/:draftId', async (req, res) => {
    const actor = await owner(req, res)
    if (!actor) return
    const { draftId } = paramsSchema.parse(req.params)
    const row = await drafts.findDraft(actor, draftId)
    if (!row || row.publishedIssueId)
      return sendProjectsError(res, 'projects/issue-draft-not-found')
    return sendProjectsResult(res, { data: serializeDraft(row), error: null })
  })

  router.patch('/:draftId', async (req, res) => {
    const actor = await owner(req, res)
    if (!actor) return
    const { draftId } = paramsSchema.parse(req.params)
    const { revision, fields } = updateSchema.parse(req.body)
    const existing = await drafts.findDraft(actor, draftId)
    if (!existing)
      return sendProjectsError(res, 'projects/issue-draft-not-found')
    if (existing.publishedIssueId || revision !== existing.revision)
      return sendProjectsError(res, 'projects/issue-draft-conflict')
    if (!(await authorizedFields(req, res, fields, actor)))
      return sendProjectsError(res, 'projects/forbidden')
    const updated = await drafts.updateDraft(actor, draftId, revision, fields)
    if (!updated) return sendProjectsError(res, 'projects/issue-draft-conflict')
    return sendProjectsResult(res, {
      data: serializeDraft(updated),
      error: null,
    })
  })

  router.delete('/:draftId', async (req, res) => {
    const actor = await owner(req, res)
    if (!actor) return
    const { draftId } = paramsSchema.parse(req.params)
    const { revision } = z
      .strictObject({ revision: z.coerce.number().int().positive() })
      .parse(req.query)
    const existing = await drafts.findDraft(actor, draftId)
    if (!existing || existing.publishedIssueId)
      return sendProjectsError(res, 'projects/issue-draft-not-found')
    const result = await drafts.discardDraft(actor, draftId, revision)
    if (!result.count)
      return sendProjectsError(res, 'projects/issue-draft-conflict')
    return sendProjectsResult(res, {
      data: { object: 'projects.issue-draft', id: draftId, deleted: true },
      error: null,
    })
  })
  return router
}
