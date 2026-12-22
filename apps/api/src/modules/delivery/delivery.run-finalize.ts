import {
  type CleanupReceiptStep,
  type RunFinalizeClientWorkItem,
  type RunFinalizeInput,
  type RunFinalizeResult,
} from '@876/projects'
import { parsePlanningFolder } from '@876/projects/planning-folder'
import { generateId } from '../../platform/ids.js'
import { getLogger } from '../../platform/logger.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as codeService from '../code/code.service.js'
import * as developmentLinks from '../development-links/development-links.service.js'
import * as docsUnits from '../docs/docs.units.js'
import { findPlanBySourceRef } from '../plans/index.js'
import * as plansService from '../plans/plans.service.js'
import * as attribution from './delivery.attribution.js'
import {
  isTerminalExecutionStatus,
  isTerminalRunStatus,
  TRANSITIONS_TO_VERIFYING,
} from './delivery.lifecycle.js'
import { importPlanningFolder } from './delivery.plan-import.js'
import { retrieveDecisionApproval } from './delivery.policy-repository.js'
import { closeDeliveredIssues } from './delivery.run-closeout.js'
import { endOpenRunSessions } from './delivery.run-closeout.repository.js'
import * as repository from './delivery.repository.js'
import { closeDeliveredBriefs } from './delivery.run-finalize-briefs.js'
import {
  describeCompletionBlockers,
  describeDecisions,
  describeDocumentation,
} from './delivery.run-finalize-report.js'
import {
  buildCleanupRecovery,
  serializeCleanupReceipt,
} from './delivery.serializers.js'
import {
  completeRun,
  resolveEnabledTenant,
  resolveRun,
  updateRun,
  type ServiceResult,
} from './delivery.service.js'

const log = getLogger('delivery-run-finalize')

function now() {
  return toDbUnixSeconds(nowUnixSeconds())
}

function parsePrNumberFromUrl(url: string): number | null {
  const canonical = developmentLinks.canonicalExternalId('pull-request', url)
  if (canonical && /^\d+$/.test(canonical)) return Number(canonical)
  const match = /\/pulls?\/(\d+)(?:[/?#]|$)/.exec(url)
  if (match?.[1]) return Number(match[1])
  const shortRef = /^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+(?:\s+)?#(\d+)$/.exec(
    url.trim()
  )
  return shortRef?.[1] ? Number(shortRef[1]) : null
}

function stripPrUrlToRepo(url: string): string | null {
  const trimmed = url.trim()
  if (!trimmed) return null
  const shortRef = /^([a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+)(?:\s+)?#\d+$/.exec(
    trimmed
  )
  if (shortRef?.[1]) return shortRef[1]
  const stripped = trimmed.replace(/\/pulls?\/\d+(?:[/?#].*)?$/, '')
  return stripped !== trimmed && stripped.length > 0 ? stripped : null
}

function normalizePrUrlInput(url: string): string {
  const trimmed = url.trim()
  const shortRef = /^([a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+)(?:\s+)?#(\d+)$/.exec(
    trimmed
  )
  if (shortRef?.[1] && shortRef?.[2]) {
    return `https://github.com/${shortRef[1]}/pull/${shortRef[2]}`
  }
  const ghPull =
    /^(https?:\/\/github\.com\/[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+)\/pulls?\/(\d+)(?:[/?#].*)?$/i.exec(
      trimmed
    )
  if (ghPull?.[1] && ghPull?.[2]) {
    return `${ghPull[1]}/pull/${ghPull[2]}`
  }
  return trimmed
}

function mapPrFileStatus(
  status: string
): 'added' | 'modified' | 'deleted' | 'renamed' {
  if (status === 'added' || status === 'copied') return 'added'
  if (status === 'removed' || status === 'deleted') return 'deleted'
  if (status === 'renamed') return 'renamed'
  return 'modified'
}

function normalizePrState(
  state: string | null | undefined
): 'open' | 'merged' | 'closed' | null {
  if (state === 'open' || state === 'merged' || state === 'closed') return state
  return null
}

function extractRawDecisionFiles(
  files: readonly { path: string }[]
): { path: string; number: number | null }[] {
  return files
    .filter((f) => /^decisions\/D\d+.*\.md$/i.test(f.path))
    .map((f) => {
      const match = /^decisions\/D(\d+)/i.exec(f.path)
      return { path: f.path, number: match?.[1] ? Number(match[1]) : null }
    })
}

export async function finalizeRun(
  organizationId: string,
  runId: string,
  input: RunFinalizeInput = {},
  caller: { verifiedPersonId: string | null } = { verifiedPersonId: null }
): Promise<ServiceResult<RunFinalizeResult>> {
  const resolved = await resolveEnabledTenant(organizationId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const tenantId = resolved.data.id

  const runResult = await resolveRun(tenantId, runId)
  if (runResult.error !== null) return runResult
  const run = runResult.data

  const dryRun = input.dryRun === true
  const steps: CleanupReceiptStep[] = []
  let effectivePlanId: string | null = run.planId ?? null

  // Step 1: plan-import
  if (input.plan) {
    const importRes = await importPlanningFolder(
      organizationId,
      run.projectId,
      {
        folder: input.plan.folder,
        files: input.plan.files,
        issue: run.issueId,
        dryRun,
        lastImportedAt: input.plan.lastImportedAt,
        expectRunId: run.id,
        verifiedPersonId: caller.verifiedPersonId,
        ...(run.planId ? { expectPlanId: run.planId } : {}),
      }
    )
    if (importRes.error) {
      let handledOwnCompletedPlan = false
      if (
        importRes.error.code === 'plan/completed' &&
        run.status === 'completed' &&
        effectivePlanId !== null
      ) {
        const storedPlan = await findPlanBySourceRef(
          tenantId,
          run.projectId,
          `plan:${input.plan.folder}`
        )
        if (storedPlan?.id === effectivePlanId) {
          handledOwnCompletedPlan = true
          steps.push({
            name: 'plan-import',
            status: 'skipped',
            detail:
              'The Run is already completed. Its plan is attached and can no longer change.',
          })
        }
      }
      if (!handledOwnCompletedPlan) {
        steps.push({
          name: 'plan-import',
          status: 'failed',
          detail: importRes.error.message,
        })
      }
    } else if (
      run.planId &&
      importRes.data.planId &&
      importRes.data.planId !== run.planId
    ) {
      steps.push({
        name: 'plan-import',
        status: 'failed',
        // TODO(guidance): wrong-Plan and wrong-Run folder messages.
        detail:
          'This plan folder belongs to a different Plan than the one on the Run. Pass the folder of the Run’s Plan with --plan.',
      })
    } else if (importRes.data.runId && importRes.data.runId !== run.id) {
      steps.push({
        name: 'plan-import',
        status: 'failed',
        detail:
          'This plan folder belongs to a different Run. Pass the folder of this Run’s Plan with --plan.',
      })
    } else {
      if (importRes.data.planId) effectivePlanId = importRes.data.planId
      const conflicts = importRes.data.items.filter(
        (item) => item.action === 'conflict'
      )
      if (conflicts.length > 0) {
        steps.push({
          name: 'plan-import',
          status: 'failed',
          detail: `Plan import conflicts in ${input.plan.folder}: ${conflicts.map((c) => c.path).join(', ')}.`,
        })
      } else {
        steps.push({
          name: 'plan-import',
          status: 'done',
          detail: dryRun
            ? `Dry run: would import plan folder ${input.plan.folder} (${importRes.data.items.length} item(s)).`
            : `Imported plan folder ${input.plan.folder} (${importRes.data.items.length} item(s)).`,
        })
      }
    }
  } else if (effectivePlanId) {
    steps.push({
      name: 'plan-import',
      status: 'done',
      detail: 'The Run has a plan attached.',
    })
  } else {
    steps.push({
      name: 'plan-import',
      status: 'skipped',
      detail: 'No plan folder supplied and no plan attached to the run.',
    })
  }

  const planImportStep = steps[steps.length - 1]!

  // Step 2: decisions
  const [runDecisions, planDecisions] = await Promise.all([
    repository.listDecisionsByRun(tenantId, run.id),
    effectivePlanId
      ? repository.listDecisionsByScope(tenantId, { planId: effectivePlanId })
      : Promise.resolve([]),
  ])
  const allDecisions = [...runDecisions, ...planDecisions]
  const knownNumbers = new Set<number>(
    allDecisions
      .map((d) => d.number)
      .filter((n): n is number => typeof n === 'number')
  )
  const knownSourceRefs = new Set<string>(
    allDecisions
      .map((d) => d.sourceRef)
      .filter((ref): ref is string => typeof ref === 'string')
  )

  const summarizeDecisions = () =>
    describeDecisions({
      tenantId,
      projectId: run.projectId,
      decisions: allDecisions,
      approval: () => retrieveDecisionApproval(run.projectId),
    })

  if (input.plan) {
    const parsed = parsePlanningFolder(input.plan.files)
    const rawDecisionFiles = extractRawDecisionFiles(input.plan.files)
    const parsedByPath = new Map(parsed.decisions.map((d) => [d.path, d]))
    const expectedDecisions = new Map<
      string,
      { path: string; number: number | null; parsedOk: boolean }
    >()
    for (const raw of rawDecisionFiles) {
      const parsedEntry = parsedByPath.get(raw.path)
      expectedDecisions.set(raw.path, {
        path: raw.path,
        number: parsedEntry?.number ?? raw.number,
        parsedOk: Boolean(parsedEntry),
      })
    }
    for (const d of parsed.decisions) {
      if (!expectedDecisions.has(d.path)) {
        expectedDecisions.set(d.path, {
          path: d.path,
          number: d.number,
          parsedOk: true,
        })
      }
    }
    const decisionList = [...expectedDecisions.values()]
    const unparseable = decisionList.filter(
      (d) => !d.parsedOk && (d.number === null || !knownNumbers.has(d.number))
    )
    const importSucceeded = planImportStep.status === 'done'

    if (decisionList.length === 0) {
      steps.push({
        name: 'decisions',
        status: allDecisions.length > 0 ? 'done' : 'skipped',
        detail:
          allDecisions.length > 0
            ? await summarizeDecisions()
            : 'No decision files in plan folder.',
      })
    } else if (unparseable.length > 0) {
      steps.push({
        name: 'decisions',
        status: 'failed',
        detail: `Unparseable Decision file(s): ${unparseable.map((d) => d.path).join(', ')}.`,
      })
    } else if (dryRun && importSucceeded) {
      steps.push({
        name: 'decisions',
        status: 'done',
        detail: `Dry run: the folder holds ${decisionList.length} Decision file(s). Recorded now: ${await summarizeDecisions()}`,
      })
    } else {
      const missing = decisionList.filter((d) => {
        if (d.number === null) return true
        const sourceNumber = parsedByPath.get(d.path)?.sourceNumber ?? d.number
        const expectedRef = `decision:${run.projectId}:${input.plan!.folder}/D${String(sourceNumber).padStart(2, '0')}`
        return !knownNumbers.has(d.number) && !knownSourceRefs.has(expectedRef)
      })
      if (missing.length > 0) {
        steps.push({
          name: 'decisions',
          status: 'failed',
          detail: `Missing Decision record(s): ${missing.map((m) => m.path).join(', ')}.`,
        })
      } else {
        steps.push({
          name: 'decisions',
          status: 'done',
          detail: await summarizeDecisions(),
        })
      }
    }
  } else if (effectivePlanId) {
    const docsRes = await plansService.listPlanDocuments(
      organizationId,
      effectivePlanId
    )
    const decisionDocs = (docsRes.data?.data ?? []).filter((doc) =>
      /^decisions\/D\d+/i.test(doc.path)
    )
    const missingDocs = decisionDocs.filter((doc) => {
      const match = /^decisions\/D(\d+)/i.exec(doc.path)
      const num = match?.[1] ? Number(match[1]) : null
      return num !== null && !knownNumbers.has(num)
    })
    if (missingDocs.length > 0) {
      steps.push({
        name: 'decisions',
        status: 'failed',
        detail: `Missing Decision record(s): ${missingDocs.map((d) => d.path).join(', ')}.`,
      })
    } else if (allDecisions.length > 0 || decisionDocs.length > 0) {
      steps.push({
        name: 'decisions',
        status: 'done',
        detail:
          allDecisions.length > 0
            ? await summarizeDecisions()
            : `${decisionDocs.length} Decision document(s) are attached to the Plan.`,
      })
    } else {
      steps.push({
        name: 'decisions',
        status: 'skipped',
        detail: 'No Decision records on the Run.',
      })
    }
  } else {
    steps.push({
      name: 'decisions',
      status: allDecisions.length > 0 ? 'done' : 'skipped',
      detail:
        allDecisions.length > 0
          ? await summarizeDecisions()
          : 'No Decision records on the Run.',
    })
  }

  const decisionsStep = steps[steps.length - 1]!

  // Step 3: links
  let linkedCommits = 0
  let linksFailed: string | null = null
  let reconcileNote: string | null = null
  const recordedShas = new Set<string>()
  const normalizedInputPrUrl = input.prUrl
    ? normalizePrUrlInput(input.prUrl)
    : null

  let prState: 'open' | 'merged' | 'closed' | null = null
  let prStateFromReconcile = false
  let prDetail: {
    state: string
    mergeCommitSha?: string | null
    mergedAt?: number | null
  } | null = null
  const existingRunPr = await developmentLinks.findRunPullRequest(
    tenantId,
    run.id,
    input.repositoryId ?? undefined
  )
  let linkedPrUrl: string | null =
    normalizedInputPrUrl ?? existingRunPr?.url ?? null
  let linkedRepoId: string | null = input.repositoryId ?? null

  if (normalizedInputPrUrl) {
    if (
      existingRunPr &&
      normalizePrUrlInput(existingRunPr.url).toLowerCase() ===
        normalizedInputPrUrl.toLowerCase()
    ) {
      linkedRepoId = linkedRepoId ?? existingRunPr.repositoryId ?? null
      prState = normalizePrState(existingRunPr.state)
    }
  } else if (existingRunPr) {
    linkedRepoId = linkedRepoId ?? existingRunPr.repositoryId ?? null
    prState = normalizePrState(existingRunPr.state)
  }

  if (!linkedPrUrl) {
    const issueLinks = await developmentLinks.list(organizationId, run.issueId)
    const runPrLinks = (issueLinks.data ?? []).filter(
      (link) => link.kind === 'pull-request' && link.runId === run.id
    )
    const prLink =
      runPrLinks.find((link) => normalizePrState(link.state) === 'merged') ??
      runPrLinks[runPrLinks.length - 1]
    if (prLink) {
      linkedPrUrl = prLink.url
      linkedRepoId = linkedRepoId ?? prLink.repositoryId ?? null
      prState = normalizePrState(prLink.state)
    }
  }

  if (!linkedRepoId) {
    const remoteCandidate =
      (linkedPrUrl ? stripPrUrlToRepo(linkedPrUrl) : null) ??
      input.commits?.find((c) => c.remoteUrl)?.remoteUrl
    const repo = await attribution.resolveChangeRepository(
      tenantId,
      run.projectId,
      { ...(remoteCandidate ? { remoteUrl: remoteCandidate } : {}) }
    )
    if (repo) linkedRepoId = repo.id
  }

  if (normalizedInputPrUrl && !linkedRepoId) {
    const issueLinks = await developmentLinks.list(organizationId, run.issueId)
    const matchingLink = (issueLinks.data ?? []).find(
      (link) =>
        link.kind === 'pull-request' &&
        normalizePrUrlInput(link.url).toLowerCase() ===
          normalizedInputPrUrl.toLowerCase()
    )
    if (matchingLink) {
      linkedRepoId = matchingLink.repositoryId ?? null
      prState = prState ?? normalizePrState(matchingLink.state)
    }
  }

  // The orchestrator's own merge confirmation counts only for the pull request
  // being finalized.
  const mergeEvidence =
    input.mergeEvidence &&
    linkedPrUrl &&
    normalizePrUrlInput(input.mergeEvidence.prUrl).toLowerCase() ===
      normalizePrUrlInput(linkedPrUrl).toLowerCase()
      ? input.mergeEvidence
      : null
  let commitsNote: string | null = null
  let prLinkNote: string | null = null

  if (input.commits && input.commits.length > 0) {
    if (dryRun) {
      linkedCommits = input.commits.length
      for (const commit of input.commits) {
        recordedShas.add(commit.sha.toLowerCase())
      }
    } else {
      const res = await attribution.recordCommits(
        organizationId,
        run.id,
        input.commits.map((commit) =>
          !commit.repositoryId && !commit.remoteUrl && linkedRepoId
            ? { ...commit, repositoryId: linkedRepoId }
            : commit
        )
      )
      if (res.error) {
        if (mergeEvidence && res.error.code === 'projects/repository-not-found')
          commitsNote = 'commits not linked: no registered repository'
        else
          linksFailed = `recordCommit (${res.error.code}): ${res.error.message}`
      }
      linkedCommits = res.recorded
      for (const commit of input.commits.slice(0, res.recorded)) {
        recordedShas.add(commit.sha.toLowerCase())
      }
    }
  }

  if (!linksFailed && normalizedInputPrUrl && !dryRun) {
    const linkRes = await developmentLinks.create(organizationId, run.issueId, {
      kind: 'pull-request',
      url: normalizedInputPrUrl,
      runId: run.id,
      ...(linkedRepoId ? { repositoryId: linkedRepoId } : {}),
    })
    if (linkRes.error) {
      if (
        mergeEvidence &&
        linkRes.error.code === 'projects/repository-not-found'
      ) {
        linkedRepoId = null
        prLinkNote =
          'repository not registered; merge taken from GitHub evidence'
      } else {
        linksFailed = `developmentLinks.create (${linkRes.error.code}): ${linkRes.error.message}`
      }
    } else {
      prState = normalizePrState(linkRes.data.state) ?? prState
    }
  }

  const effectivePrNumber =
    input.prNumber ?? (linkedPrUrl ? parsePrNumberFromUrl(linkedPrUrl) : null)

  if (!linksFailed && linkedRepoId && effectivePrNumber !== null) {
    if (!dryRun) {
      const reconciled = await codeService.reconcilePullRequest(
        organizationId,
        linkedRepoId,
        effectivePrNumber
      )
      if (!reconciled.error && reconciled.data) {
        prDetail = reconciled.data
        prState = normalizePrState(reconciled.data.state)
        prStateFromReconcile = true
      } else {
        const stored = await codeService.getStoredPullRequest(
          organizationId,
          linkedRepoId,
          effectivePrNumber
        )
        if (!stored.error && stored.data) {
          prDetail = stored.data
          prState = normalizePrState(stored.data.state)
          reconcileNote = `stored PR state used (${reconciled.error?.code ?? 'reconcile failed'})`
        } else if (
          reconciled.error &&
          !mergeEvidence &&
          reconciled.error.code !==
            'projects/github-repository-not-connected' &&
          reconciled.error.code !== 'projects/github-integration-removed'
        ) {
          linksFailed = `reconcilePullRequest (${reconciled.error.code}): ${reconciled.error.message}`
        } else if (reconciled.error) {
          reconcileNote = `reconcile unavailable (${reconciled.error.code}); PR state not assumed merged`
        }
      }
    } else {
      const stored = await codeService.getStoredPullRequest(
        organizationId,
        linkedRepoId,
        effectivePrNumber
      )
      if (!stored.error && stored.data) {
        prDetail = stored.data
        prState = normalizePrState(stored.data.state)
      }
    }
  }

  // GitHub reconcile wins whenever it answers; the orchestrator's evidence
  // fills in only when it gives no state.
  const confirmedByClient =
    mergeEvidence !== null && !(prStateFromReconcile && prState !== null)
  if (confirmedByClient) {
    prState = 'merged'
    prStateFromReconcile = false
  }
  const mergeConfirmed =
    prState === 'merged' && (prStateFromReconcile || confirmedByClient)

  // Step 4 prep (also tells Step 3 whether commits/paths were already recorded on the Run)
  const storedPaths = await repository.listRunChangedPaths(tenantId, run.id)
  let prChangedPaths: Array<{
    path: string
    oldPath?: string | null
    status: 'added' | 'modified' | 'deleted' | 'renamed'
  }> = []

  if (
    !dryRun &&
    !linksFailed &&
    prState === 'merged' &&
    prStateFromReconcile &&
    linkedRepoId &&
    effectivePrNumber !== null
  ) {
    const mergeCommitSha =
      typeof prDetail?.mergeCommitSha === 'string' &&
      /^[0-9a-fA-F]{7,64}$/.test(prDetail.mergeCommitSha)
        ? prDetail.mergeCommitSha
        : null
    const needsMergeCommit = Boolean(
      mergeCommitSha && !recordedShas.has(mergeCommitSha.toLowerCase())
    )
    const hasRecordedPaths =
      storedPaths.length > 0 ||
      (input.commits ?? []).some((c) => c.paths.length > 0) ||
      (input.changedPaths?.length ?? 0) > 0

    if (
      (needsMergeCommit || !hasRecordedPaths) &&
      typeof codeService.listPullRequestFiles === 'function'
    ) {
      const filesRes = await codeService.listPullRequestFiles(
        organizationId,
        linkedRepoId,
        effectivePrNumber
      )
      if (filesRes && !filesRes.error && filesRes.data) {
        prChangedPaths = filesRes.data.files.map((file) => ({
          path: file.filename,
          ...(file.previousFilename ? { oldPath: file.previousFilename } : {}),
          status: mapPrFileStatus(file.status),
        }))
      }
    }

    if (needsMergeCommit && mergeCommitSha) {
      const mergeCommitRes = await attribution.recordCommit(
        organizationId,
        run.id,
        {
          repositoryId: linkedRepoId,
          sha: mergeCommitSha,
          parentSha: null,
          committedAt:
            typeof prDetail?.mergedAt === 'number'
              ? prDetail.mergedAt
              : nowUnixSeconds(),
          paths: prChangedPaths,
        }
      )
      if (mergeCommitRes.error) {
        linksFailed = `recordCommit (${mergeCommitRes.error.code}): ${mergeCommitRes.error.message}`
      } else {
        linkedCommits++
        recordedShas.add(mergeCommitSha.toLowerCase())
      }
    }
  }

  if (linksFailed) {
    steps.push({
      name: 'links',
      status: 'failed',
      detail: linksFailed,
    })
  } else if (
    linkedCommits > 0 ||
    linkedPrUrl !== null ||
    effectivePrNumber !== null ||
    storedPaths.length > 0 ||
    prChangedPaths.length > 0
  ) {
    const prStateLabel = confirmedByClient
      ? `merged (client-gh, merge commit ${mergeEvidence!.mergeCommitSha})`
      : prState
        ? `${prState} (${prStateFromReconcile ? 'reconciled' : 'stored, not reconciled'})`
        : 'unknown'
    steps.push({
      name: 'links',
      status: 'done',
      detail: `Commits linked: ${linkedCommits}; PR state: ${prStateLabel}${[reconcileNote, commitsNote, prLinkNote].map((note) => (note ? `; ${note}` : '')).join('')}.`,
    })
  } else {
    steps.push({
      name: 'links',
      status: 'skipped',
      detail: 'No commits or pull request provided or linked.',
    })
  }

  // Step 4: docs-check
  let documentation: RunFinalizeResult['documentation']
  const pathMap = new Map<
    string,
    {
      path: string
      status?: 'added' | 'modified' | 'deleted' | 'renamed'
      hash?: string
    }
  >()
  for (const item of storedPaths) {
    pathMap.set(item.path, { path: item.path, status: item.status })
  }
  for (const item of prChangedPaths) {
    pathMap.set(item.path, { path: item.path, status: item.status })
  }
  for (const commit of input.commits ?? []) {
    for (const p of commit.paths) {
      pathMap.set(p.path, { path: p.path, status: p.status })
    }
  }
  for (const p of input.changedPaths ?? []) {
    pathMap.set(p.path, {
      path: p.path,
      ...(p.status ? { status: p.status } : {}),
      ...(p.hash ? { hash: p.hash } : {}),
    })
  }
  const changedPaths = [...pathMap.values()].map((item) => ({
    path: item.path,
    ...(item.status === 'deleted' ? { status: 'deleted' as const } : {}),
    ...(item.hash ? { hash: item.hash } : {}),
  }))

  if (changedPaths.length === 0) {
    steps.push({
      name: 'docs-check',
      status: 'done',
      detail: 'No changed paths recorded for this run.',
    })
  } else {
    // During dryRun, omit noImpact writes so checkUnits stays strictly read-only
    // while still reading already-recorded no-impact resolutions for this run.
    const docsRes = await docsUnits.checkUnits(organizationId, run.projectId, {
      paths: changedPaths,
      runId: run.id,
      ...(!dryRun && input.noImpact ? { noImpact: input.noImpact } : {}),
      ...(linkedRepoId ? { repositoryId: linkedRepoId } : {}),
    })
    if (docsRes.error) {
      steps.push({
        name: 'docs-check',
        status: 'failed',
        detail: docsRes.error.message,
      })
    } else {
      const openReqs = docsRes.data.requirements.filter(
        (r) => r.status === 'open'
      )
      const rejected = docsRes.data.rejected
      if (openReqs.length > 0 || rejected.length > 0) {
        const described = describeDocumentation(run.id, openReqs, rejected)
        documentation = described.documentation
        steps.push({
          name: 'docs-check',
          status: 'failed',
          detail: described.detail,
        })
      } else {
        steps.push({
          name: 'docs-check',
          status: 'done',
          detail: `Checked ${changedPaths.length} path(s); ${docsRes.data.requirements.length} requirement(s) satisfied or no-impact.`,
        })
      }
    }
  }

  // Issues and Goals: close what the merged pull request delivers
  if (mergeConfirmed) {
    steps.push(
      ...(await closeDeliveredIssues({
        organizationId,
        tenantId,
        runId: run.id,
        runIssueId: run.issueId,
        prTitle: input.prTitle,
        prBody: input.prBody,
        mergeSource: confirmedByClient ? 'client-gh' : 'GitHub reconcile',
        dryRun,
      }))
    )
  } else {
    const detail = `Merge not confirmed (PR state: ${prState ?? 'unknown'}${input.mergeEvidence && !mergeEvidence ? '; merge evidence names a different pull request' : ''}).`
    steps.push(
      { name: 'issues', status: 'skipped', detail },
      { name: 'goals', status: 'skipped', detail }
    )
  }

  // Briefs: close what the merged pull request delivered. This runs before
  // sessions end, so a Brief with a live worker is still recognised.
  const prLabel = linkedPrUrl
    ? linkedPrUrl
    : effectivePrNumber !== null
      ? `PR #${effectivePrNumber}`
      : 'merged PR'
  const briefs = await closeDeliveredBriefs({
    organizationId,
    tenantId,
    runId: run.id,
    runIssueId: run.issueId,
    prTitle: input.prTitle,
    prBody: input.prBody,
    prLabel,
    mergeConfirmed,
    requestedKeys: input.completeBriefs ?? [],
    dryRun,
  })
  if (briefs.step) steps.push(briefs.step)

  // Sessions and Run completion on a confirmed merge, then the client work list
  const runExecutions = await repository.listExecutionsByRun(tenantId, run.id)
  const ownExecutions = runExecutions.filter((e) => e.runId === run.id)
  const openSessionIds = ownExecutions
    .filter((e) => !isTerminalExecutionStatus(e.status))
    .map((e) => e.id)
  const runningRoot = ownExecutions.find(
    (e) =>
      e.parentExecutionId === null &&
      e.status === 'running' &&
      (e.role === undefined ||
        e.role === 'implementer' ||
        e.role === 'orchestrator')
  )

  let currentRunStatus: string = run.status
  let completionBlocker: string | null = null
  const endedSessionIds: string[] = []
  const endSessions = async (keepIds: readonly string[]) => {
    endedSessionIds.push(
      ...(await endOpenRunSessions(tenantId, run.id, keepIds, now()))
    )
  }
  if (!dryRun && mergeConfirmed) {
    // Open sessions would block completion; the finalizing root stays open so
    // completion can close it with the Run.
    await endSessions(
      runningRoot && !isTerminalRunStatus(currentRunStatus)
        ? [runningRoot.id]
        : []
    )
  }
  if (!dryRun && mergeConfirmed && !isTerminalRunStatus(currentRunStatus)) {
    const hops = TRANSITIONS_TO_VERIFYING[currentRunStatus] ?? []
    for (const nextStatus of hops) {
      const transitionRes = await updateRun(organizationId, run.id, {
        status: nextStatus,
      })
      if (transitionRes.error) {
        completionBlocker = `The Run could not move from ${currentRunStatus} to ${nextStatus}: ${transitionRes.error.message}`
        break
      }
      currentRunStatus = transitionRes.data.status
    }

    if (!completionBlocker && currentRunStatus === 'verifying') {
      const runLabel = run.title?.trim()
      const completionSummary = runLabel
        ? `${runLabel} delivered in ${prLabel}.`
        : `Completed on merged PR ${prLabel}.`
      const completeRes = await completeRun(
        organizationId,
        run.id,
        {
          result: 'completed',
          completionSummary,
          ...(runningRoot
            ? {
                finalizingExecutionId: runningRoot.id,
                recordOpenTasksUnfinished: true,
              }
            : {}),
        },
        null,
        false,
        undefined,
        !runningRoot
      )
      if (completeRes.error) {
        const blockerDetails = completeRes.error.blockers?.length
          ? ` (${completeRes.error.blockers.map((b) => `${b.kind}: ${b.ids.join(', ')}`).join('; ')})`
          : ''
        completionBlocker = `The Run could not be completed: ${completeRes.error.message}${blockerDetails}`
      } else {
        currentRunStatus = completeRes.data.status
        if (runningRoot) endedSessionIds.push(runningRoot.id)
      }
    }
    if (currentRunStatus !== 'completed') await endSessions([])
  }

  steps.push(
    !mergeConfirmed
      ? {
          name: 'sessions',
          status: 'skipped',
          detail: 'Merge not confirmed; sessions left open.',
        }
      : dryRun
        ? {
            name: 'sessions',
            status: 'skipped',
            detail: `Dry run: would end ${openSessionIds.length} open session(s).`,
          }
        : {
            name: 'sessions',
            status: 'done',
            detail:
              endedSessionIds.length > 0
                ? `Ended ${endedSessionIds.length} open session(s).`
                : 'No open sessions on the Run.',
          }
  )

  const runCompleted = currentRunStatus === 'completed'
  // A dry run with a confirmed merge, and a refused completion, both need the
  // real blockers. Reading them writes nothing.
  const blockers =
    !runCompleted && mergeConfirmed && !isTerminalRunStatus(currentRunStatus)
      ? await describeCompletionBlockers({
          tenantId,
          projectId: run.projectId,
          runId: run.id,
          finalizerExecutionId: runningRoot?.id,
          closedBriefIds: briefs.closedBriefIds,
        }).catch((error: unknown) => {
          log.warn(
            { tenantId, runId: run.id, err: error },
            'finalize_blockers_unreadable'
          )
          return null
        })
      : null
  const wouldComplete = dryRun && blockers?.length === 0
  // TODO(guidance): why a Run is not completed.
  const notCompletedReason = (): string => {
    if (isTerminalRunStatus(currentRunStatus))
      return `The Run is ${currentRunStatus} (not completed), so no cleanup receipt is written and the plan folder stays.`
    const lead = `The Run is ${currentRunStatus} (not completed).`
    if (mergeConfirmed) {
      const listed = blockers?.length ? `\n${blockers.join('\n')}` : ''
      if (completionBlocker) return `${lead} ${completionBlocker}${listed}`
      if (listed) return `${lead} These stop it:${listed}`
      return `${lead} Run finalize again without --dry-run to complete it.`
    }
    if (prState === 'open' || prState === 'closed')
      return `${lead} The pull request is not merged (PR state: ${prState}). Merge it or complete the Run, then finalize again.`
    if (prState === 'merged')
      return `${lead} The merge is recorded (stored, not reconciled) but not confirmed. Finalize again from a checkout where gh can read the pull request.`
    return `${lead} The merge is not confirmed, because the pull request's state is unknown. Pass --pr <url> from a checkout where gh can read it.`
  }
  const runNotCompletedBlocker: string | null =
    runCompleted || wouldComplete ? null : notCompletedReason()

  const allExecutionIds = ownExecutions.map((e) => e.id)
  const openChildren = ownExecutions.filter(
    (e) => e.parentExecutionId !== null && !isTerminalExecutionStatus(e.status)
  )
  const runtimeBindings = await repository.listRuntimeBindingsByExecutionIds(
    tenantId,
    openChildren.map((e) => e.id)
  )
  const authorityByExecutionId = new Map(
    runtimeBindings.map((b) => [b.executionId, b.authority])
  )
  const openChildExecutionIds: string[] = []
  const nonOwnedOpenChildExecutionIds: string[] = []
  for (const child of openChildren) {
    const authority = authorityByExecutionId.get(child.id)
    if (authority && authority !== 'projects') {
      nonOwnedOpenChildExecutionIds.push(child.id)
    } else {
      openChildExecutionIds.push(child.id)
    }
  }

  const planFolder =
    input.planFolder ??
    (input.plan?.folder
      ? input.plan.folder.startsWith('plans/')
        ? input.plan.folder
        : `plans/${input.plan.folder}`
      : null)
  const planSafelyRecorded =
    planImportStep.status !== 'failed' && decisionsStep.status !== 'failed'
  const planFolderBlockedReason = !planFolder
    ? null
    : !planSafelyRecorded
      ? 'plan-import or decisions failed; refusing to delete plan folder'
      : runNotCompletedBlocker
  const shouldRemovePlanFolder = Boolean(
    planFolder &&
    planSafelyRecorded &&
    (runCompleted || wouldComplete) &&
    (mergeConfirmed || input.removePlanFolder === true)
  )

  const clientWork: RunFinalizeClientWorkItem[] = [
    {
      step: 'children',
      runId: run.id,
      openChildExecutionIds,
      nonOwnedOpenChildExecutionIds,
      allExecutionIds,
    },
    {
      step: 'worktrees',
      runId: run.id,
      executionIds: allExecutionIds,
    },
    {
      step: 'temp',
      runId: run.id,
      executionIds: allExecutionIds,
    },
    {
      step: 'plan-folder',
      runId: run.id,
      folder: planFolder,
      shouldRemove: shouldRemovePlanFolder,
      prState,
      removePlanFolder: Boolean(input.removePlanFolder),
      blockedReason: planFolderBlockedReason,
    },
  ]

  const clientStepByName = new Map<string, CleanupReceiptStep>(
    (input.clientSteps ?? []).map((s) => [s.name, s])
  )

  steps.push(
    clientStepByName.get('children') ?? {
      name: 'children',
      status:
        openChildExecutionIds.length === 0 &&
        nonOwnedOpenChildExecutionIds.length === 0
          ? 'done'
          : 'skipped',
      detail:
        openChildExecutionIds.length === 0 &&
        nonOwnedOpenChildExecutionIds.length === 0
          ? 'No running child executions.'
          : [
              ...(openChildExecutionIds.length > 0
                ? [
                    `${openChildExecutionIds.length} running child execution(s) pending client cancellation.`,
                  ]
                : []),
              ...(nonOwnedOpenChildExecutionIds.length > 0
                ? [
                    `${nonOwnedOpenChildExecutionIds.length} externally launched child execution(s) must be stopped where they run.`,
                  ]
                : []),
            ].join(' '),
    }
  )
  steps.push(
    clientStepByName.get('worktrees') ?? {
      name: 'worktrees',
      status: 'skipped',
      detail: 'Pending client worktree cleanup.',
    }
  )
  steps.push(
    clientStepByName.get('temp') ?? {
      name: 'temp',
      status: 'skipped',
      detail: 'Pending client temp cleanup.',
    }
  )
  steps.push(
    clientStepByName.get('plan-folder') ?? {
      name: 'plan-folder',
      status: 'skipped',
      detail: planFolderBlockedReason
        ? planFolderBlockedReason
        : shouldRemovePlanFolder
          ? `Pending client deletion of ${planFolder}.`
          : prState === 'merged' && !mergeConfirmed
            ? 'PR state is stored (not reconciled) and --remove-plan-folder was not passed.'
            : 'PR is not merged and --remove-plan-folder was not passed.',
    }
  )

  // Receipt
  const remainingSet = new Set<string>(input.remaining ?? [])
  for (const nonOwnedId of nonOwnedOpenChildExecutionIds) {
    remainingSet.add(`execution:${nonOwnedId}`)
  }
  const remaining = [...remainingSet]

  let receipt = null
  if (dryRun) {
    steps.push({
      name: 'receipt',
      status: 'skipped',
      detail: [
        'Dry run: cleanup receipt not written.',
        ...(wouldComplete ? ['Finalize would complete the Run.'] : []),
        ...(runNotCompletedBlocker ? [runNotCompletedBlocker] : []),
      ].join(' '),
    })
  } else if (!runCompleted) {
    steps.push({
      name: 'receipt',
      status: 'failed',
      detail: runNotCompletedBlocker!,
    })
  } else {
    const existingReceipt = await repository.findCleanupReceipt(
      tenantId,
      run.id
    )
    const receiptId = existingReceipt?.id ?? generateId('runCleanupReceipt')
    steps.push({
      name: 'receipt',
      status: 'done',
      detail: 'Wrote the cleanup receipt.',
    })
    const recoveryForReceipt = buildCleanupRecovery(run.id, steps, remaining)
    const saved = await repository.upsertCleanupReceipt({
      id: receiptId,
      tenantId,
      runId: run.id,
      steps: steps.map((s) => ({
        name: s.name,
        status: s.status,
        ...(s.detail !== undefined ? { detail: s.detail } : {}),
      })),
      remaining,
      recovery: recoveryForReceipt,
      now: now(),
    })
    receipt = serializeCleanupReceipt(saved)
  }

  const recovery = buildCleanupRecovery(run.id, steps, remaining)

  return {
    data: {
      runId: run.id,
      dryRun,
      prState,
      steps,
      clientWork,
      remaining,
      recovery,
      receipt,
      ...(documentation ? { documentation } : {}),
    },
    error: null,
  }
}
