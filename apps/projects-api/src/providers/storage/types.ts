import type { StorageOperations } from '@876/projects/host-contracts/storage'
import type { z } from 'zod'
import type { filesRetrieveCallerProjectionSchema } from '@876/projects/host-contracts/storage'
type FileCallerAssertion = z.output<typeof filesRetrieveCallerProjectionSchema>
/** Storage operations Projects uses for artifacts, plans, and attachments. */
export interface StorageProvider {
  createClient(): StorageOperations
}
export type { FileCallerAssertion }
