import { createHash } from 'node:crypto'
import {
  issueIntakeFormSchema,
  type IssueIntakeForm,
  type IssueIntakeReceipt,
  type CreateIssueIntakeFormInput,
  type SubmitIssueIntakeFormInput,
} from '@876/projects/contracts'
import { prisma } from '../../db/index.js'
import type { IssueIntakeForm as FormRow } from '../../db/generated/prisma/client.js'
import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { generateId } from '../../platform/ids.js'
import {
  fromDbUnixSeconds,
  nowUnixSeconds,
  toDbUnixSeconds,
} from '../../platform/timestamps.js'
import { create as createIssue } from '../issues/index.js'
import { resolveTenant } from '../tenants/index.js'

function present(row: FormRow): IssueIntakeForm {
  return issueIntakeFormSchema.parse({
    object: 'projects.issue-intake-form',
    id: row.id,
    name: row.name,
    description: row.description,
    questions: row.questions,
    closedAt: row.closedAt === null ? null : fromDbUnixSeconds(row.closedAt),
    createdAt: fromDbUnixSeconds(row.createdAt),
  })
}

export async function listForms(
  organizationId: string
): Promise<ServiceResult<IssueIntakeForm[]>> {
  const tenant = await resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const rows = await prisma.issueIntakeForm.findMany({
    where: { tenantId: tenant.id },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 100,
  })
  return { data: rows.map(present), error: null }
}

export async function createForm(
  organizationId: string,
  input: CreateIssueIntakeFormInput,
  actorUserId: string
): Promise<ServiceResult<IssueIntakeForm>> {
  const tenant = await resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const row = await prisma.issueIntakeForm.create({
    data: {
      id: generateId('issueIntakeForm'),
      tenantId: tenant.id,
      name: input.name,
      description: input.description || null,
      questions: input.questions,
      createdAt: toDbUnixSeconds(nowUnixSeconds()),
      createdBy: actorUserId,
    },
  })
  return { data: present(row), error: null }
}

function formNotFound() {
  return {
    data: null,
    error: getError('projects/issue-intake-form-not-found'),
  } as const
}

export async function closeForm(
  organizationId: string,
  id: string
): Promise<ServiceResult<IssueIntakeForm>> {
  const tenant = await resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const where = { tenantId: tenant.id, id }
  await prisma.issueIntakeForm.updateMany({
    where: { ...where, closedAt: null },
    data: { closedAt: toDbUnixSeconds(nowUnixSeconds()) },
  })
  const row = await prisma.issueIntakeForm.findFirst({ where })
  return row ? { data: present(row), error: null } : formNotFound()
}

type CheckProject = (projectId: string) => Promise<boolean>

export async function retrieveOpenForm(
  organizationId: string,
  id: string,
  canWriteProject: CheckProject
): Promise<ServiceResult<IssueIntakeForm>> {
  const tenant = await resolveTenant(organizationId)
  if (
    !tenant?.triageProjectId ||
    !(await canWriteProject(tenant.triageProjectId))
  )
    return formNotFound()
  const row = await prisma.issueIntakeForm.findFirst({
    where: { tenantId: tenant.id, id, closedAt: null },
  })
  return row ? { data: present(row), error: null } : formNotFound()
}

export function buildIntakeAnswers(
  form: IssueIntakeForm,
  answers: Record<string, string>
) {
  const declared = new Set(form.questions.map((question) => question.key))
  if (Object.keys(answers).some((key) => !declared.has(key))) {
    return {
      error: 'An answer refers to a question that is not on this form.',
    } as const
  }
  const pairs: [string, string][] = []
  const blocks: string[] = []
  for (const question of form.questions) {
    const answer = Object.hasOwn(answers, question.key)
      ? (answers[question.key]?.trim() ?? '')
      : ''
    if (question.required && answer === '')
      return { error: `${question.label} is required.` } as const
    if (answer === '') continue
    if (question.kind === 'select' && !question.options.includes(answer))
      return { error: `Choose a valid answer for ${question.label}.` } as const
    if (
      question.kind === 'text' &&
      (answer.length > 240 || /[\r\n]/.test(answer))
    )
      return { error: `${question.label} needs one short line.` } as const
    const title = question.label.replace(
      /[\\<>`*_[\]#]/g,
      (char) => '\\' + char
    )
    blocks.push(
      `**${title}**\n\n` +
        answer
          .split(/\r?\n/)
          .map((line) => '    ' + line)
          .join('\n')
    )
    pairs.push([question.key, answer])
  }
  return { pairs, description: blocks.join('\n\n') || null }
}

class ClosedIntakeError extends Error {}

export async function submitForm(
  organizationId: string,
  formId: string,
  actor: { userId: string; membershipId?: string | null },
  input: SubmitIssueIntakeFormInput,
  canWriteProject: CheckProject
): Promise<ServiceResult<IssueIntakeReceipt>> {
  const tenant = await resolveTenant(organizationId)
  if (
    !tenant?.triageProjectId ||
    !(await canWriteProject(tenant.triageProjectId))
  )
    return formNotFound()
  const triage = tenant.triageProjectId
  const row = await prisma.issueIntakeForm.findFirst({
    where: { id: formId, tenantId: tenant.id },
  })
  if (!row) return formNotFound()
  const answers = buildIntakeAnswers(present(row), input.answers)
  if ('error' in answers)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'answers',
        description: answers.error,
      }),
    }
  const payloadHash = createHash('sha256')
    .update(JSON.stringify([input.title, answers.pairs]))
    .digest('hex')
  const key = {
    tenantId: tenant.id,
    formId,
    userId: actor.userId,
    requestId: input.requestId,
  }
  const receipt = (issue: {
    id: string
    identifier: string
  }): ServiceResult<IssueIntakeReceipt> => ({
    data: {
      object: 'projects.issue-intake-receipt',
      issueId: issue.id,
      identifier: issue.identifier,
    },
    error: null,
  })
  const previous =
    async (): Promise<ServiceResult<IssueIntakeReceipt> | null> => {
      const existing = await prisma.issueIntakeSubmission.findUnique({
        where: { tenantId_formId_userId_requestId: key },
        select: {
          payloadHash: true,
          issue: { select: { id: true, identifier: true, deletedAt: true } },
        },
      })
      if (!existing) return null
      if (existing.payloadHash !== payloadHash)
        return {
          data: null,
          error: getError('projects/issue-intake-request-conflict'),
        }
      if (existing.issue.deletedAt != null)
        return { data: null, error: getError('projects/issue-not-found') }
      return receipt(existing.issue)
    }
  const replay = await previous()
  if (replay) return replay
  if (row.closedAt != null) return formNotFound()
  try {
    const result = await createIssue(
      organizationId,
      {
        title: input.title,
        description: answers.description,
        creatorUserId: actor.userId,
        projectId: triage,
      },
      {
        organizationId,
        actor: { type: 'user', id: actor.userId },
        membershipId: actor.membershipId ?? undefined,
        descriptionProvenance: 'untrusted-external',
        suppressDescriptionMentions: true,
        autoAssignAgentWork: false,
        inCreateTransaction: async (tx, issue) => {
          const active = await tx.transactionClient.$queryRaw<
            Array<{ id: string }>
          >`
          SELECT id FROM projects_issue_intake_forms
          WHERE tenant_id = ${tenant.id} AND id = ${formId} AND closed_at IS NULL
          FOR SHARE
        `
          if (!active.length) throw new ClosedIntakeError()
          await tx.transactionClient.issueIntakeSubmission.create({
            data: {
              ...key,
              payloadHash,
              issueId: issue.id,
              createdAt: toDbUnixSeconds(nowUnixSeconds()),
            },
          })
        },
      }
    )
    return result.error
      ? { data: null, error: result.error }
      : receipt(result.data)
  } catch (error) {
    if (error instanceof ClosedIntakeError) return formNotFound()
    if (
      error !== null &&
      typeof error === 'object' &&
      'code' in error &&
      error.code === 'P2002'
    ) {
      const raced = await previous()
      if (raced) return raced
    }
    throw error
  }
}
