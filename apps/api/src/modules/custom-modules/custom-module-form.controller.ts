import { createHash, randomUUID } from 'node:crypto'
import type { Request, Response } from 'express'
import {
  customModuleFormConfigInputSchema,
  customModuleFormConfigSchema,
  customModuleFormSubmissionSchema,
  type CustomModuleFormSubmission,
} from '@876/projects/contracts'

import { prisma } from '../../db/index.js'
import { sendProjectsError, sendProjectsResult } from '../../http/result.js'
import { getSessionPrincipal } from '../../http/session-auth.js'
import { isAgentRequest } from '../../http/person-attestation.js'
import {
  canWriteSharedScope,
  resolveProjectActor,
  resolveProjectScope,
} from '../software/project-access.js'
import * as tenants from '../tenants/index.js'
import { moduleParamsSchema } from './custom-modules.schemas.js'
import * as moduleService from './custom-modules.service.js'

async function access(
  req: Request,
  res: Response,
  permission: 'projects.edit' | 'settings.edit'
) {
  const { organizationId, moduleId } = moduleParamsSchema.parse(req.params)
  const session = getSessionPrincipal(res)
  if (
    !session ||
    session.organizationId !== organizationId ||
    !session.permissions.includes(permission) ||
    isAgentRequest(req, res)
  ) {
    sendProjectsError(res, 'projects/forbidden')
    return null
  }
  const tenant = await tenants.resolveTenant(organizationId)
  const mod = tenant
    ? await prisma.customModule.findFirst({
        where: { tenantId: tenant.id, id: moduleId, deletedAt: null },
        select: {
          id: true,
          scope: true,
          projectId: true,
          intakeForm: true,
          restrictedToRoleKeys: true,
        },
      })
    : null
  if (
    !tenant ||
    !mod ||
    (mod.scope === 'project' && !mod.projectId) ||
    (mod.restrictedToRoleKeys.length &&
      !mod.restrictedToRoleKeys.some((role) =>
        session.permissions.includes(role)
      ))
  ) {
    sendProjectsError(res, 'projects/custom-module-not-found')
    return null
  }
  const actor = await resolveProjectActor(req, res, tenant.id)
  if (
    actor.kind !== 'person' ||
    actor.userId !== session.userId ||
    actor.denied
  ) {
    sendProjectsError(res, 'projects/forbidden')
    return null
  }
  if (mod.projectId) {
    const target = await resolveProjectScope(
      organizationId,
      mod.projectId,
      actor,
      'write',
      {
        notFoundCode: 'projects/custom-module-not-found',
      }
    )
    if (target.error) {
      sendProjectsResult(res, { data: null, error: target.error })
      return null
    }
  } else {
    const shared = await canWriteSharedScope(tenant.id, actor)
    if (!shared.ok) {
      sendProjectsResult(res, { data: null, error: shared.error })
      return null
    }
  }
  const form = customModuleFormConfigSchema.safeParse(mod.intakeForm)
  return {
    organizationId,
    tenantId: tenant.id,
    mod,
    session,
    form: form.success ? form.data : null,
  }
}

export async function retrieveSettings(req: Request, res: Response) {
  const ctx = await access(req, res, 'settings.edit')
  if (!ctx) return
  return sendProjectsResult(res, { data: { form: ctx.form }, error: null })
}

export async function updateSettings(req: Request, res: Response) {
  const ctx = await access(req, res, 'settings.edit')
  if (!ctx) return
  const input = customModuleFormConfigInputSchema.parse(req.body)
  if (
    input.enabled &&
    (await prisma.customModuleField.count({
      where: { tenantId: ctx.tenantId, moduleId: ctx.mod.id },
    })) > 100
  )
    return sendProjectsError(res, 'projects/custom-module-form-too-many-fields')
  const form = { ...input, revision: randomUUID() }
  const changed = await prisma.customModule.updateMany({
    where: {
      tenantId: ctx.tenantId,
      id: ctx.mod.id,
      projectId: ctx.mod.projectId,
      deletedAt: null,
    },
    data: { intakeForm: form },
  })
  if (!changed.count)
    return sendProjectsError(res, 'projects/custom-module-not-found')
  return sendProjectsResult(res, { data: { form }, error: null })
}

export async function retrieveForm(req: Request, res: Response) {
  const ctx = await access(req, res, 'projects.edit')
  if (!ctx) return
  if (!ctx.form?.enabled)
    return sendProjectsError(res, 'projects/custom-module-not-found')
  res.setHeader('Cache-Control', 'private, no-store')
  const fields = await moduleService.listModuleFields(
    ctx.organizationId,
    ctx.mod.id
  )
  if (fields.error) return sendProjectsResult(res, fields)
  if (fields.data.length > 100)
    return sendProjectsError(res, 'projects/custom-module-form-too-many-fields')
  return sendProjectsResult(res, {
    data: { moduleId: ctx.mod.id, form: ctx.form, fields: fields.data },
    error: null,
  })
}

/** Sort property names so retries are independent of field serialization order. */
function submissionHash(input: CustomModuleFormSubmission) {
  const fields = [...input.fields].sort((a, b) =>
    a.key < b.key ? -1 : a.key > b.key ? 1 : 0
  )
  return createHash('sha256')
    .update(
      JSON.stringify({ revision: input.revision, title: input.title, fields })
    )
    .digest('hex')
}

class FormChanged extends Error {}

export async function submitForm(req: Request, res: Response) {
  const ctx = await access(req, res, 'projects.edit')
  if (!ctx) return
  if (!ctx.form?.enabled)
    return sendProjectsError(res, 'projects/custom-module-not-found')
  const input = customModuleFormSubmissionSchema.parse(req.body)
  if (input.revision !== ctx.form.revision)
    return sendProjectsError(res, 'projects/custom-module-form-changed')
  const key = {
    tenantId: ctx.tenantId,
    moduleId: ctx.mod.id,
    userId: ctx.session.userId,
    nonce: input.nonce,
  }
  const hash = submissionHash(input)
  const prior = () =>
    prisma.customModuleFormSubmission.findUnique({
      where: { tenantId_moduleId_userId_nonce: key },
      select: { hash: true, recordId: true },
    })
  function replay(receipt: { hash: string; recordId: string }) {
    if (receipt.hash !== hash)
      return sendProjectsError(
        res,
        'projects/custom-module-form-retry-conflict'
      )
    return sendProjectsResult(res, {
      data: { recordId: receipt.recordId },
      error: null,
    })
  }
  res.setHeader('Cache-Control', 'private, no-store')
  const first = await prior()
  if (first) return replay(first)
  try {
    const result = await moduleService.createRecord(
      ctx.organizationId,
      ctx.mod.id,
      {
        title: input.title,
        fields: input.fields,
        projectId: ctx.mod.projectId,
        createdBy: ctx.session.userId,
      },
      ctx.session.permissions,
      {
        inCreateTransaction: async (tx, recordId) => {
          const [current] = await tx.$queryRaw<
            { intake_form: unknown; project_id: string | null }[]
          >`
          SELECT intake_form, project_id FROM projects_custom_modules
          WHERE tenant_id = ${ctx.tenantId} AND id = ${ctx.mod.id} AND deleted_at IS NULL
          FOR NO KEY UPDATE
        `
          const checked = customModuleFormConfigSchema.safeParse(
            current?.intake_form
          )
          if (
            !checked.success ||
            !checked.data.enabled ||
            checked.data.revision !== input.revision ||
            current?.project_id !== ctx.mod.projectId
          )
            throw new FormChanged()
          await tx.customModuleFormSubmission.create({
            data: { ...key, hash, recordId },
          })
        },
      }
    )
    if (result.error) return sendProjectsResult(res, result)
    return sendProjectsResult(
      res,
      { data: { recordId: result.data.id }, error: null },
      201
    )
  } catch (error) {
    const committed = await prior()
    if (committed) return replay(committed)
    if (error instanceof FormChanged)
      return sendProjectsError(res, 'projects/custom-module-form-changed')
    throw error
  }
}
