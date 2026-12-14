import { Router, type Request, type Response } from 'express'
import {
  createIssueIntakeFormSchema,
  submitIssueIntakeFormSchema,
} from '@876/projects/contracts'
import { sendProjectsError, sendProjectsResult } from '../../http/result.js'
import {
  getSessionPrincipal,
  requireInternalKeyOrSession,
} from '../../http/session-auth.js'
import {
  resolveProjectActor,
  resolveProjectScope,
} from '../software/project-access.js'
import {
  closeForm,
  createForm,
  listForms,
  retrieveOpenForm,
  submitForm,
} from './service.js'

async function person(req: Request, res: Response, permission: string) {
  const actor = await resolveProjectActor(req, res)
  const userId = actor.userId ?? actor.attestedUserId
  const permissions =
    getSessionPrincipal(res)?.permissions ??
    actor.teamPrincipal?.permissions ??
    []
  if (
    !userId ||
    actor.kind === 'agent' ||
    actor.denied ||
    !permissions.includes(permission)
  )
    return null
  return { userId, membershipId: actor.membershipId, actor }
}

export function createIssueIntakeRouter() {
  const router = Router({ mergeParams: true })
  const manage = requireInternalKeyOrSession({
    module: 'issues',
    permission: 'settings.edit',
  })
  const submit = requireInternalKeyOrSession({
    module: 'issues',
    permission: 'issues.create',
  })
  router.get('/', manage, async (req, res) => {
    if (!(await person(req, res, 'settings.edit')))
      return sendProjectsError(res, 'projects/forbidden')
    res.set('Cache-Control', 'private, no-store')
    return sendProjectsResult(
      res,
      await listForms(String(req.params.organizationId))
    )
  })
  router.post('/', manage, async (req, res) => {
    const actor = await person(req, res, 'settings.edit')
    if (!actor) return sendProjectsError(res, 'projects/forbidden')
    const parsed = createIssueIntakeFormSchema.safeParse(req.body)
    if (!parsed.success)
      return sendProjectsError(res, 'projects/invalid-request')
    return sendProjectsResult(
      res,
      await createForm(
        String(req.params.organizationId),
        parsed.data,
        actor.userId
      ),
      201
    )
  })
  router.post('/:formId/close', manage, async (req, res) => {
    if (!(await person(req, res, 'settings.edit')))
      return sendProjectsError(res, 'projects/forbidden')
    return sendProjectsResult(
      res,
      await closeForm(
        String(req.params.organizationId),
        String(req.params.formId)
      )
    )
  })
  router.get('/:formId', submit, async (req, res) => {
    const actor = await person(req, res, 'issues.create')
    if (!actor) return sendProjectsError(res, 'projects/forbidden')
    const org = String(req.params.organizationId)
    res.set('Cache-Control', 'private, no-store')
    return sendProjectsResult(
      res,
      await retrieveOpenForm(
        org,
        String(req.params.formId),
        async (project) =>
          (await resolveProjectScope(org, project, actor.actor, 'write')).scope
            ?.projectId === project
      )
    )
  })
  router.post('/:formId/submit', submit, async (req, res) => {
    const actor = await person(req, res, 'issues.create')
    if (!actor) return sendProjectsError(res, 'projects/forbidden')
    const parsed = submitIssueIntakeFormSchema.safeParse(req.body)
    if (!parsed.success)
      return sendProjectsError(res, 'projects/invalid-request')
    const org = String(req.params.organizationId)
    return sendProjectsResult(
      res,
      await submitForm(
        org,
        String(req.params.formId),
        actor,
        parsed.data,
        async (project) =>
          (await resolveProjectScope(org, project, actor.actor, 'write')).scope
            ?.projectId === project
      ),
      201
    )
  })
  return router
}
