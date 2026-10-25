import type { TimeOperations } from '@876/projects/host-contracts/time'
/** Session authority is retained when a host forwards a signed-in user's token. */
export interface TimeProvider {
  readonly enabled: boolean
  createClient(context: {
    accessToken?: string
    actorUserId?: string
    requestId?: string
  }): TimeOperations
}
