import { Pool, type PoolClient } from 'pg'
import { getLogger } from '../platform/logger.js'

const log = getLogger('database')
type ConnectCallback = Parameters<Pool['connect']>[0]

export class ObservedPool extends Pool {
  override connect(): Promise<PoolClient>
  override connect(callback: ConnectCallback): void
  override connect(callback?: ConnectCallback): Promise<PoolClient> | void {
    const started = Date.now()
    const observe = () => {
      const waitMs = Date.now() - started
      if (waitMs > 1000) log.warn({ waitMs }, 'database_acquire_slow')
    }
    if (callback) {
      return super.connect((error, client, release) => {
        observe()
        callback(error, client, release)
      })
    }
    return super.connect().finally(observe)
  }
}
