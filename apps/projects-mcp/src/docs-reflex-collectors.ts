import type { ProjectsOperatorClient } from '@876/projects/operator'
import type {
  SoftwareReconcileInput,
  DocsCheckpointInput,
} from '@876/projects/contracts'
import { MAX_DOCS_SNAPSHOT_BYTES } from '@876/projects/contracts'
import { collectDocsSnapshot } from './docs-collectors'
import { observeLocalProjectSource } from './project-source-observation'
import { contractEntryDetector } from '@876/projects/software-detection'

export function referenceCollectorForPath(
  path: string
): 'openapi' | '876-error-registry' | null {
  return (
    contractEntryDetector.detect({ manifests: [], encounteredPaths: [path] })
      .referenceSources[0]?.collector ?? null
  )
}

// This runs inside runs_complete: no additional agent MCP round trip.
export async function prepareCompletionReferences(
  client: ProjectsOperatorClient,
  organizationId: string,
  runId: string,
  input?: Omit<DocsCheckpointInput, 'runId' | 'checkpoint'>
) {
  const directory = process.env.INIT_CWD ?? process.cwd()
  const local = await observeLocalProjectSource(directory)
  const docs: Omit<DocsCheckpointInput, 'runId' | 'checkpoint'> = {
    changes: [],
    topics: [],
    paths: [],
    intent: 'implementation',
    implemented: true,
    ...input,
    source: local.observation,
    references: [],
    referenceFailures: [],
    acceptedLocalCommit: undefined,
  }
  const warnings: string[] = []
  try {
    const run = await client.delivery.runs.retrieve(organizationId, runId)
    if (run.error) throw new Error('Run lookup failed.')
    const pending = await client.docs.pendingObservation(
      organizationId,
      run.data.projectId,
      runId
    )
    if (pending.error) throw new Error('Pending reference lookup failed.')
    const provided = (input?.references ?? []).map((snapshot) => ({
      sourceId: snapshot.sourceId,
      sourcePath: snapshot.sourcePath,
      collectorKey: snapshot.collectorKey,
      owner:
        snapshot.collectorKey === '876-error-registry'
          ? (snapshot.payload.errors.find((error) => error.owner)?.owner ??
            null)
          : null,
    }))
    const references = [
      ...new Map(
        [...(pending.data.references ?? []), ...provided].map((reference) => [
          `${reference.sourceId}:${reference.collectorKey}:${reference.sourcePath}`,
          reference,
        ])
      ).values(),
    ].slice(-4)
    let bytes = 0
    for (const reference of references) {
      const identity = `${reference.sourceId}:${reference.collectorKey}:${reference.sourcePath}`
      try {
        if (
          pending.data.source &&
          pending.data.source.key !== local.observation.key
        )
          throw new Error('Different local source.')
        const fresh = await collectDocsSnapshot({
          key: reference.collectorKey,
          directory,
          path: reference.sourcePath,
          sourceId: reference.sourceId,
          revision: local.observation.vcs?.revision ?? null,
          owner: reference.owner ?? undefined,
          sourceEvidence: local.observation,
          removed: reference.collectorKey === '876-error-registry',
        })
        bytes += Buffer.byteLength(JSON.stringify(fresh))
        if (bytes > MAX_DOCS_SNAPSHOT_BYTES)
          throw new Error('Completion snapshot budget exceeded.')
        docs.references!.push(fresh)
      } catch {
        docs.referenceFailures!.push(identity)
        warnings.push(
          `Docs reference ${reference.sourcePath} needs attention; its earlier snapshot will not publish.`
        )
      }
    }
    const final = await observeLocalProjectSource(directory)
    if (
      final.observation.key !== local.observation.key ||
      final.observation.vcs?.revision !== local.observation.vcs?.revision
    ) {
      docs.referenceFailures = ['*']
      warnings.push(
        'Workspace revision changed during final reference verification.'
      )
    } else if (local.committed && final.committed)
      docs.acceptedLocalCommit = final.observation.vcs?.revision ?? undefined
    docs.source = final.observation
    for (const reference of docs.references ?? [])
      reference.sourceEvidence = {
        ...local.observation,
        worktree: {
          clean: Boolean(local.committed && final.committed),
          scope: local.observation.rootPath || null,
        },
      }
  } catch {
    docs.referenceFailures = ['*']
    warnings.push(
      'Final Docs reference verification needs attention; implementation completion remains intact.'
    )
  }
  return { docs, warnings }
}

export async function prepareWorkReferences(
  client: ProjectsOperatorClient,
  organizationId: string,
  projectId: string,
  input: SoftwareReconcileInput
): Promise<{ input: SoftwareReconcileInput; warnings: string[] }> {
  if (
    input.docs?.intent === 'brainstorm' ||
    (input.docs?.intent === 'accepted-decision' && !input.docs.implemented)
  )
    return { input, warnings: [] }
  const paths = [
    ...new Set([
      ...input.changes.flatMap((change) =>
        change.paths.map((path) => path.path)
      ),
      ...(input.docs?.paths ?? []),
    ]),
  ]
    .filter((path) => referenceCollectorForPath(path))
    .slice(0, 4)
  if (!paths.length) return { input, warnings: [] }
  const directory = process.env.INIT_CWD ?? process.cwd()
  const warnings: string[] = []
  const references: NonNullable<
    NonNullable<SoftwareReconcileInput['docs']>['references']
  > = []
  let observedSource: NonNullable<SoftwareReconcileInput['docs']>['source']
  try {
    const local = await observeLocalProjectSource(directory)
    const source = await client.software.observeSource(
      organizationId,
      projectId,
      local.observation
    )
    if (source.error)
      return {
        input,
        warnings: [
          `Docs needs attention (${source.error.code}); reference collection can retry.`,
        ],
      }
    observedSource = local.observation
    for (const path of paths) {
      try {
        const key = referenceCollectorForPath(path)!
        const prefix = local.observation.rootPath
          ? `${local.observation.rootPath}/`
          : ''
        const repositoryPath = input.changes.some((change) =>
          change.paths.some((item) => item.path === path)
        )
        if (prefix && repositoryPath && !path.startsWith(prefix)) {
          warnings.push(
            `Reference ${path} belongs outside this observed source; observe that source separately.`
          )
          continue
        }
        const sourcePath =
          prefix && path.startsWith(prefix) ? path.slice(prefix.length) : path
        const removed = input.changes.some((change) =>
          change.paths.some(
            (item) => item.path === path && item.status === 'deleted'
          )
        )
        const snapshot = await collectDocsSnapshot({
          key,
          directory,
          path: sourcePath,
          sourceId: source.data.id,
          revision: local.observation.vcs?.revision ?? null,
          removed,
          sourceEvidence: local.observation,
        })
        references.push(snapshot)
      } catch {
        warnings.push(
          `Docs reference ${path} could not be collected; implementation remains intact.`
        )
      }
    }
  } catch {
    warnings.push(
      'Docs source observation failed; reference collection can retry.'
    )
  }
  if (!references.length) return { input, warnings }
  const bounded: typeof references = []
  let bytes = 0
  for (const reference of [
    ...(input.docs?.references ?? []),
    ...references,
  ].slice(-4)) {
    const size = Buffer.byteLength(JSON.stringify(reference))
    if (bytes + size > MAX_DOCS_SNAPSHOT_BYTES) {
      warnings.push(
        `Reference ${reference.sourcePath} exceeds the checkpoint snapshot budget; collect it separately.`
      )
      continue
    }
    bytes += size
    bounded.push(reference)
  }
  return {
    input: {
      ...input,
      docs: {
        checkpoint: 'segment',
        paths,
        topics: [],
        intent: 'implementation',
        implemented: true,
        ...input.docs,
        changes: [
          ...new Set([
            ...(input.docs?.changes ?? []),
            ...references.map((reference) =>
              reference.collectorKey === 'openapi'
                ? ('endpoint' as const)
                : ('error' as const)
            ),
          ]),
        ],
        source: observedSource,
        references: bounded,
      },
    },
    warnings,
  }
}
