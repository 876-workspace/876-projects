import { createDaemonHttpApi, type DaemonHttpApi, type OperationLock, type OperationLockLease } from '@876/projects/agent-daemon'
import { cliClientIdentity } from '../version.js'
import { resolveDaemonCredentials } from './api.js'

export async function resolveLockHttp(
  homeDir: string,
  env: Record<string, string | undefined> = process.env,
  fetchImpl?: typeof globalThis.fetch
): Promise<DaemonHttpApi | null> {
  if (env.PROJECTS_DELEGATION_TOKEN) {
    if (!env.PROJECTS_API_URL || !env.PROJECTS_ORGANIZATION_ID) return null
    const token = env.PROJECTS_DELEGATION_TOKEN
    return createDaemonHttpApi({
      baseUrl: env.PROJECTS_API_URL,
      organizationId: env.PROJECTS_ORGANIZATION_ID,
      credential: {
        headersFor: async () => ({
          data: { authorization: `Bearer ${token}` },
          error: null,
        }),
      },
      client: cliClientIdentity(),
      ...(fetchImpl ? { fetch: fetchImpl } : {}),
    })
  }
  const credentials = await resolveDaemonCredentials(homeDir)
  return credentials
    ? createDaemonHttpApi({
        ...credentials,
        client: cliClientIdentity(),
        ...(fetchImpl ? { fetch: fetchImpl } : {}),
      })
    : null
}

/** The lease is never outboxed: a failed renewal immediately stops exclusive work. */
export class OperationLease {
  private timer?: ReturnType<typeof setTimeout>
  private renewing: Promise<void> | null = null
  private stopped = false
  private constructor(private http: DaemonHttpApi, private lease: OperationLockLease) {}

  static async acquire(http: DaemonHttpApi, input: Omit<OperationLockLease, 'fencingToken'>) {
    const result = await http.post<OperationLock>('/delivery/operation-locks/acquire', input, AbortSignal.timeout(10_000))
    if (result.error) return { data: null, error: result.error }
    return { data: new OperationLease(http, { ...input, fencingToken: result.data.fencingToken }), error: null }
  }

  get fencingToken() { return this.lease.fencingToken }

  start(onLost: () => void) {
    const schedule = () => {
      this.timer = setTimeout(() => {
        this.renewing = this.http.post('/delivery/operation-locks/renew', this.lease, AbortSignal.timeout(10_000))
          .then((result) => {
            if (this.stopped) return
            if (result.error) { onLost(); return }
            schedule()
          }, () => { if (!this.stopped) onLost() })
      }, this.lease.ttlSeconds * 1000 / 3)
    }
    schedule()
  }

  async release() {
    this.stopped = true
    clearTimeout(this.timer)
    await this.renewing
    return this.http.post('/delivery/operation-locks/release', this.lease, AbortSignal.timeout(10_000))
  }
}
