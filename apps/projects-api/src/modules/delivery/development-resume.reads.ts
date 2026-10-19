import type {
  DevelopmentResumeResult,
  DevelopmentResumeSections,
} from '@876/projects/contracts'
import { issuePrioritySchema } from '@876/projects/contracts'
import * as comments from '../comments/index.js'
import * as attachments from '../record-attachments/index.js'
import * as tasks from '../run-tasks/index.js'
import * as discussions from '../discussions/index.js'
import type { SerializedIssue } from '../issues/index.js'
import * as issues from '../issues/index.js'
import { resolveEffectiveRunTrackingPolicy } from './delivery.policy-snapshot.js'
import { getPlan } from './delivery.plan-doc-service.js'
import { latestResumeReport } from './delivery.report-repository.js'
import * as repository from './delivery.repository.js'
import type { RunRow } from './delivery.serializers.js'
import {
  boundedResumeSection,
  resumeSection,
} from './development-resume.context.js'

function boundedText(text: string, budget: number) {
  let bytes = 0
  let result = ''
  for (const character of text) {
    bytes += Buffer.byteLength(JSON.stringify(character)) - 2
    if (bytes > budget) break
    result += character
  }
  return result
}

export async function loadResumeContext(
  organizationId: string,
  tenantId: string,
  run: RunRow,
  issue: Pick<
    SerializedIssue,
    | 'id'
    | 'identifier'
    | 'title'
    | 'description'
    | 'status'
    | 'priority'
    | 'blocked'
  >,
  sessionId: string
) {
  const [
    plan,
    taskList,
    thread,
    manifest,
    reports,
    checks,
    dependencies,
    linkedDiscussions,
    nativeLists,
    criteria,
    issueDependencies,
  ] = await Promise.all([
    getPlan(organizationId, run.id, { include_body: true }),
    tasks.listRunTasks(organizationId, run.id),
    comments.list(organizationId, issue.id, { limit: 100, order: 'newest' }),
    attachments.list(organizationId, {
      resourceType: 'issue',
      resourceId: issue.id,
      includeComments: true,
      limit: 50,
    }),
    latestResumeReport(tenantId, run.id),
    repository.listChecksByRun(tenantId, run.id),
    repository.listDependenciesByRun(tenantId, run.id),
    discussions.listIssueDiscussions(organizationId, issue.id),
    tasks.listNativeChecklists(organizationId, run.id),
    repository.listCriteriaByIssue(tenantId, issue.id),
    issues.listDependencies(organizationId, issue.id),
  ])
  const warnings: DevelopmentResumeResult['warnings'] = []
  function unavailable<T>(code: string, message: string, data: T) {
    warnings.push({ code, message, blocking: false, retryable: false })
    return {
      ...resumeSection(data),
      included: false,
      authoritative: false,
      count: null,
      returned: 0,
    }
  }
  const issueData = {
    id: issue.id,
    identifier: issue.identifier,
    title: issue.title,
    description:
      issue.description === null ? null : boundedText(issue.description, 12000),
    status: issue.status,
    priority: issuePrioritySchema.parse(issue.priority),
    blocked: issue.blocked,
  }
  const issueSection: DevelopmentResumeSections['issue'] =
    resumeSection(issueData)
  if (issueData.description !== issue.description) {
    issueSection.truncated = true
    issueSection.continuationCursor = JSON.stringify({
      tool: 'issue_get',
      ref: issue.id,
    })
  }
  const planData = plan.data
    ? {
        id: plan.data.id,
        revisionId: plan.data.revisionId,
        title: plan.data.title,
        bodyMarkdown: boundedText(plan.data.bodyMarkdown ?? '', 48000),
        updatedAt: plan.data.updatedAt,
        contentFormat: plan.data.contentFormat,
      }
    : null
  const planSection = plan.error
    ? unavailable(plan.error.code, plan.error.message, planData)
    : resumeSection(planData)
  if (plan.data && planData?.bodyMarkdown !== plan.data.bodyMarkdown) {
    planSection.truncated = true
    planSection.continuationCursor = JSON.stringify({
      tool: 'issue_plan_get',
      runId: run.id,
      includeBody: true,
    })
  }
  if (
    issue.description &&
    issue.description.length > 2000 &&
    planData?.bodyMarkdown.includes(issue.description)
  ) {
    issueData.description = null
    issueSection.contentReferences = {
      description:
        'plan.data.bodyMarkdown contains the exact Issue description',
    }
    issueSection.truncated = false
    issueSection.continuationCursor = null
  }
  const taskCounts: Record<string, number> = {
    completed: 0,
    'in-progress': 0,
    pending: 0,
    blocked: 0,
    canceled: 0,
    skipped: 0,
    failed: 0,
  }
  const openTasks = (taskList.data ?? [])
    .filter((task) => !task.nativeRemoved)
    .map((task) => ({
      id: task.id,
      title: task.title,
      status: task.runAttempt?.status ?? task.status,
      revision: task.revision,
      blockingReason: task.blockingReason,
    }))
  for (const task of openTasks)
    taskCounts[task.status] = (taskCounts[task.status] ?? 0) + 1
  const open = openTasks.filter(
    (task) => !['completed', 'canceled', 'skipped'].includes(task.status)
  )
  const boundedTasks = boundedResumeSection(
    open,
    16000,
    open.length,
    (item) => item.id
  )
  const latestNative = nativeLists.data?.find(
    (snapshot) => snapshot.sessionId === sessionId
  )
  const nativeSync: NonNullable<
    DevelopmentResumeSections['tasks']['data']
  >['nativeSync'] = {
    status:
      latestNative?.syncStatus === 'synced'
        ? 'healthy'
        : latestNative || nativeLists.error
          ? 'degraded'
          : 'unsupported',
    blocking: false,
    warning:
      latestNative?.syncStatus === 'synced'
        ? null
        : 'Native Task synchronization is unavailable or degraded. Continue with stable Projects Tasks; do not retry an identical rejected snapshot.',
  }
  const taskData = { counts: taskCounts, open: boundedTasks.data, nativeSync }
  const taskSection = taskList.error
    ? unavailable(taskList.error.code, taskList.error.message, taskData)
    : { ...boundedTasks, data: taskData }
  if (taskSection.truncated)
    taskSection.continuationCursor = JSON.stringify({
      tool: 'run_tasks_list',
      run: run.id,
    })
  const commentItems = (thread.data?.items ?? []).map((comment) => ({
    id: comment.id,
    body: comment.body,
    updatedAt: comment.updatedAt,
  }))
  const commentSection = thread.error
    ? unavailable(thread.error.code, thread.error.message, commentItems)
    : boundedResumeSection(
        commentItems,
        24000,
        thread.data.totalCount ?? commentItems.length,
        (item) => item.id
      )
  if (commentSection.truncated)
    commentSection.continuationCursor = JSON.stringify({
      tool: 'issue_comments',
      ref: issue.id,
      order: 'newest',
      startingAfter: commentSection.data?.at(-1)?.id,
    })
  const files = manifest.data
    ? [
        ...manifest.data.attachments,
        ...manifest.data.commentAttachments.flatMap(
          (group) => group.attachments
        ),
      ].map((file) => ({
        fileId: file.fileId,
        name: file.name,
        contentType: file.contentType,
        sizeBytes: file.sizeBytes,
      }))
    : []
  const attachmentSection = manifest.error
    ? unavailable(manifest.error.code, manifest.error.message, files)
    : boundedResumeSection(files, 10000, files.length, (file) => file.fileId)
  if (attachmentSection.truncated)
    attachmentSection.continuationCursor = JSON.stringify({
      tool: 'record_attachments_list',
      resourceType: 'issue',
      resourceId: issue.id,
      includeComments: true,
      limit: 50,
    })
  if (manifest.data?.truncated) {
    attachmentSection.truncated = true
    attachmentSection.count = null
    if (attachmentSection.returned === files.length)
      attachmentSection.continuationCursor = JSON.stringify({
        tool: 'record_attachments_list',
        resourceType: 'issue',
        resourceId: issue.id,
        includeComments: true,
        cursor: manifest.data.nextCursor,
      })
  }
  if (manifest.data?.unavailableCount) {
    attachmentSection.authoritative = false
    warnings.push({
      code: 'projects/record-attachment-unavailable',
      message: `${manifest.data.unavailableCount} attachment records are unavailable.`,
      blocking: false,
      retryable: false,
    })
  }
  const latestReportData = reports
    ? {
        id: reports.id,
        executionId: reports.executionId,
        summary: boundedText(reports.summary, 4000),
        createdAt: Number(reports.createdAt),
      }
    : null
  const pendingItems = [
    ...checks
      .filter(
        (check) => !['passed', 'skipped', 'waived'].includes(check.status)
      )
      .map((check) => ({ id: check.id, name: check.name })),
    ...criteria
      .filter((criterion) => !['passed', 'waived'].includes(criterion.status))
      .map((criterion) => ({ id: criterion.id, name: criterion.description })),
  ]
  const discussionItems = linkedDiscussions.data?.slice(0, 50) ?? []
  const discussionSection = linkedDiscussions.error
    ? unavailable(
        linkedDiscussions.error.code,
        linkedDiscussions.error.message,
        discussionItems
      )
    : boundedResumeSection(
        discussionItems,
        8000,
        linkedDiscussions.data.length,
        (discussion) => discussion.id
      )
  if (linkedDiscussions.data?.length === 51) discussionSection.count = null
  if (discussionSection.truncated)
    discussionSection.continuationCursor = JSON.stringify({
      tool: 'discussions_list',
      project: run.projectId,
      ref: issue.id,
      startingAfter: discussionSection.data?.at(-1)?.id,
    })
  const policy = resolveEffectiveRunTrackingPolicy(run).verificationPolicy
  const verification = {
    policy,
    required: criteria.length + (policy === 'required' ? checks.length : 0),
    passed:
      checks.filter((check) => check.status === 'passed').length +
      criteria.filter((criterion) => criterion.status === 'passed').length,
    failed:
      checks.filter((check) => check.status === 'failed').length +
      criteria.filter((criterion) => criterion.status === 'failed').length,
    pending:
      checks.filter((check) => check.status === 'pending').length +
      criteria.filter((criterion) => criterion.status === 'pending').length,
    pendingItems: boundedResumeSection(pendingItems, 6000).data,
  }
  const dependencyItems = [
    ...dependencies.map((item) => ({
      id: item.id,
      fromType: item.fromType,
      fromId: item.fromId,
      toType: item.toType,
      toId: item.toId,
    })),
    ...(issueDependencies.data?.predecessors ?? []).map((item) => ({
      id: item.id,
      fromType: 'issue',
      fromId: item.predecessorIssueId,
      toType: 'issue',
      toId: item.successorIssueId,
    })),
  ]
  const dependencySection = boundedResumeSection(
    dependencyItems,
    4000,
    dependencyItems.length,
    (item) => item.id
  )
  if (dependencySection.truncated)
    dependencySection.continuationCursor = JSON.stringify({
      tools: [
        { tool: 'issue_dependencies_list', ref: issue.id },
        { tool: 'run_context', run: run.id },
      ],
    })
  if (issueDependencies.error) {
    warnings.push({
      code: issueDependencies.error.code,
      message: issueDependencies.error.message,
      blocking: false,
      retryable: false,
    })
    dependencySection.authoritative = false
  }
  const sections: DevelopmentResumeSections = {
    issue: issueSection,
    plan: planSection,
    tasks: taskSection,
    comments: commentSection,
    attachments: attachmentSection,
    latestReport: {
      ...resumeSection(latestReportData),
      truncated:
        reports !== null && latestReportData?.summary !== reports.summary,
      continuationCursor:
        reports && latestReportData?.summary !== reports.summary
          ? JSON.stringify({ tool: 'execution_report_get', report: reports.id })
          : null,
    },
    verification: {
      ...resumeSection(verification),
      truncated: verification.pendingItems.length < pendingItems.length,
      continuationCursor:
        verification.pendingItems.length < pendingItems.length
          ? JSON.stringify({ tool: 'run_context', run: run.id })
          : null,
    },
    dependencies: dependencySection,
    discussions: discussionSection,
  }
  return { sections, warnings }
}
