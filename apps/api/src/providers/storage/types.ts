import type { z } from 'zod'
import type { filesRetrieveCallerProjectionSchema } from '@876/projects/host-contracts/storage'
type FileCallerAssertion = z.output<typeof filesRetrieveCallerProjectionSchema>
export type { FileCallerAssertion }
