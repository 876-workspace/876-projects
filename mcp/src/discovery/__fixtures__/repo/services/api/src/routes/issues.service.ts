import { getError } from '../errors.js'

export function closeIssue(closed: boolean, charged: boolean) {
  if (closed) return { error: getError('acme/issue-closed') }
  if (!charged) return { error: getError('billing/card-declined') }
  return { error: null }
}
