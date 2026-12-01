import { isAbsolute, relative, resolve } from 'node:path'
import { normalizeRepository } from '@876/projects/repository-identity'
import {
  ancestorsFromHolders,
  decidePath,
  type PathIndex,
} from '@876/projects/path-claims'
import type { PathCheckResult } from '@876/projects'
import { checkoutKey, execGit, type GitRunner } from './uncommitted.js'

export type RepoInfo = {
  toplevel: string
  repository: string
  branch: string | null
  checkout: string
}

/** Where a working directory lives: repository root, normalized remote, branch. Cached briefly. */
export class RepoResolver {
  private readonly cache = new Map<string, { at: number; info: RepoInfo | null }>()
  constructor(
    private readonly git: GitRunner = execGit,
    private readonly ttlMs = 10_000,
    private readonly now: () => number = Date.now
  ) {}

  async resolve(cwd: string): Promise<RepoInfo | null> {
    const hit = this.cache.get(cwd)
    if (hit && this.now() - hit.at < this.ttlMs) return hit.info
    const [top, remote, branch] = await Promise.all([
      this.git(cwd, ['rev-parse', '--show-toplevel']),
      this.git(cwd, ['remote', 'get-url', 'origin']),
      this.git(cwd, ['rev-parse', '--abbrev-ref', 'HEAD']),
    ])
    const toplevel = top?.trim()
    const repository = remote ? normalizeRepository(remote.trim()) : ''
    const name = branch?.trim()
    const info =
      toplevel && repository
        ? {
            toplevel,
            repository,
            branch: name && name !== 'HEAD' ? name : null,
            checkout: checkoutKey(toplevel),
          }
        : null
    this.cache.set(cwd, { at: this.now(), info })
    return info
  }
}

export type PathIndexOptions = {
  machineId: string
  fetchIndex: () => Promise<PathIndex | null>
  /** The synchronous server call, made once per session per unclaimed path. */
  serverCheck: (
    sessionId: string,
    input: {
      path: string
      repository: string
      branch?: string
      machineId: string
      checkout: string
    }
  ) => Promise<PathCheckResult | null>
  git?: GitRunner
  now?: () => number
}

export type LocalVerdict = { decision: 'allow' | 'extend' | 'block'; line: string | null }

/**
 * The daemon's cache of every claim and uncommitted checkout the user may
 * see, fed by the heartbeat's change marker. It answers repeat edits and
 * known blocks locally; the server stays the authority and is asked once per
 * session per unclaimed path (an `extend`).
 */
export class LocalPathIndex {
  private index: PathIndex | null = null
  private fetching: Promise<void> | null = null
  /** Paths the server confirmed for a session: repeat edits answer from here. */
  private readonly confirmed = new Map<string, Set<string>>()
  private readonly waiters = new Set<() => void>()
  private readonly repos: RepoResolver

  constructor(private readonly options: PathIndexOptions) {
    this.repos = new RepoResolver(options.git)
  }

  get version(): string | null {
    return this.index?.version ?? null
  }

  /** Called with the heartbeat's marker: fetches the index only when it moved. */
  onVersion(version: string | undefined): Promise<void> {
    if (!version || version === this.index?.version) return Promise.resolve()
    this.fetching ??= this.options
      .fetchIndex()
      .then((index) => {
        if (index) this.set(index)
      })
      .catch(() => undefined)
      .finally(() => {
        this.fetching = null
      })
    return this.fetching
  }

  set(index: PathIndex): void {
    this.index = index
    for (const wake of [...this.waiters]) wake()
  }

  private nowSeconds(): number {
    return Math.floor((this.options.now ?? Date.now)() / 1000)
  }

  async check(params: {
    sessionId?: string
    cwd: string
    paths: readonly string[]
  }): Promise<LocalVerdict> {
    const info = await this.repos.resolve(params.cwd)
    if (!info) return { decision: 'allow', line: null }
    const holders = this.index?.holders ?? []
    const sessionId = params.sessionId ?? null
    const own = sessionId
      ? holders.find((h) => h.kind === 'issue' && h.executionId === sessionId)
      : undefined
    const confirmed = sessionId
      ? (this.confirmed.get(sessionId) ?? new Set<string>())
      : new Set<string>()
    let warning: string | null = null
    let decision: LocalVerdict['decision'] = 'allow'
    for (const raw of params.paths) {
      const absolute = isAbsolute(raw) ? raw : resolve(params.cwd, raw)
      const path = relative(info.toplevel, absolute)
      if (!path || path.startsWith('..') || isAbsolute(path)) continue
      if (confirmed.has(path)) continue
      const verdict = decidePath({
        path,
        repository: info.repository,
        branch: info.branch,
        caller: {
          userId: this.index?.viewerUserId ?? null,
          executionId: sessionId,
          ancestorExecutionIds: ancestorsFromHolders(sessionId, holders),
          runId: own?.runId ?? null,
          machineId: this.options.machineId,
          checkout: info.checkout,
          hasClaim: Boolean(own),
        },
        holders,
        ownScope: [...(own?.paths ?? []), ...confirmed],
        now: this.nowSeconds(),
      })
      if (verdict.decision === 'block')
        return { decision: 'block', line: verdict.line }
      warning ??= verdict.line
      if (verdict.decision === 'extend' && sessionId) {
        // The one synchronous server call: it serializes two sessions
        // extending the same path and returns exactly one winner.
        const server = await this.options
          .serverCheck(sessionId, {
            path,
            repository: info.repository,
            ...(info.branch ? { branch: info.branch } : {}),
            machineId: this.options.machineId,
            checkout: info.checkout,
          })
          .catch(() => null)
        if (server?.decision === 'block')
          return { decision: 'block', line: server.line }
        if (server) {
          confirmed.add(path)
          this.confirmed.set(sessionId, confirmed)
          decision = 'extend'
          warning ??= server.line
        }
      }
    }
    return { decision, line: warning }
  }

  /** Resolves when no live claim holds the Issue; woken by index changes. */
  waitForRelease(
    issue: string,
    timeoutMs: number,
    signal?: AbortSignal
  ): Promise<{ released: boolean; line: string }> {
    const holds = () =>
      (this.index?.holders ?? []).find(
        (h) => h.kind === 'issue' && h.issueIdentifier === issue
      )
    return new Promise((resolveWait) => {
      let timer: NodeJS.Timeout | undefined
      const finish = (released: boolean, line: string) => {
        if (timer) clearTimeout(timer)
        this.waiters.delete(check)
        signal?.removeEventListener('abort', onAbort)
        resolveWait({ released, line })
      }
      const check = () => {
        if (!holds()) finish(true, `${issue} is no longer claimed.`)
      }
      const onAbort = () => finish(false, `Stopped waiting for ${issue}.`)
      if (!holds())
        return resolveWait({ released: true, line: `${issue} is not claimed.` })
      this.waiters.add(check)
      signal?.addEventListener('abort', onAbort, { once: true })
      timer = setTimeout(
        () => finish(false, `${issue} is still claimed.`),
        Math.max(0, timeoutMs)
      )
      timer.unref?.()
    })
  }
}
