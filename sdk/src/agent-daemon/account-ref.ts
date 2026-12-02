import { createHash } from 'node:crypto'
import {
  buildInstallAccountIdentity,
  formatAccountRefPayload,
} from '../accounts.js'

/** Derive a deterministic, tenant-salted SHA-256 hex reference for a provider account. */
export function computeAccountRef(input: {
  salt: string
  providerKey: string
  identity: string
}): string {
  return createHash('sha256')
    .update(formatAccountRefPayload(input))
    .digest('hex')
}

/** Derive a tenant-scoped reference from a user-confirmed cross-machine link. */
export function computeLinkedAccountRef(input: {
  salt: string
  providerKey: string
  linkId: string
}): string {
  return computeAccountRef({ ...input, identity: `confirmed-link:${input.linkId.toLowerCase()}` })
}

/** Derive an accountRef for a machine-local install or fallback configuration path. */
export function computeInstallAccountRef(input: {
  salt: string
  providerKey: string
  machineId: string
  configLocation: string
}): string {
  return computeAccountRef({
    salt: input.salt,
    providerKey: input.providerKey,
    identity: buildInstallAccountIdentity(input.machineId, input.configLocation),
  })
}
