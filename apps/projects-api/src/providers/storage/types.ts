import type { FileCallerAssertion } from '@876/storage'
type StorageSdkClient = ReturnType<typeof import('@876/storage/service').create876StorageServiceClient>
/** Storage operations Projects uses for artifacts, plans, and attachments. */
export interface StorageProvider {
  createClient(): {
    files: Pick<StorageSdkClient['files'], 'delete' | 'retrieve' | 'createReadUrl'>
    uploads: Pick<StorageSdkClient['uploads'], 'create' | 'complete'>
    resourceLinks: Pick<StorageSdkClient['resourceLinks'], 'list'>
  }
}
export type { FileCallerAssertion }
