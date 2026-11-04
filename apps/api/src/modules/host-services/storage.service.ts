import type { z } from 'zod'
import type * as contracts from '@876/projects/host-contracts/storage'
import { providers } from '../../providers/index.js'

export function filesRetrieve(
  args: z.output<typeof contracts.filesRetrieveArgsSchema>
) {
  return providers.storage.createClient().files.retrieve(...args)
}

export function filesCreateReadUrl(
  args: z.output<typeof contracts.filesCreateReadUrlArgsSchema>
) {
  return providers.storage.createClient().files.createReadUrl(...args)
}

export function filesDelete(
  args: z.output<typeof contracts.filesDeleteArgsSchema>
) {
  return providers.storage.createClient().files.delete(...args)
}

export function uploadsCreate(
  args: z.output<typeof contracts.uploadsCreateArgsSchema>
) {
  return providers.storage.createClient().uploads.create(...args)
}

export function uploadsComplete(
  args: z.output<typeof contracts.uploadsCompleteArgsSchema>
) {
  return providers.storage.createClient().uploads.complete(...args)
}

export function resourceLinksList(
  args: z.output<typeof contracts.resourceLinksListArgsSchema>
) {
  return providers.storage.createClient().resourceLinks.list(...args)
}

export function resourceLinksCreate(
  args: z.output<typeof contracts.resourceLinksCreateArgsSchema>
) {
  return providers.storage.createClient().resourceLinks.create(...args)
}

export function resourceLinksDelete(
  args: z.output<typeof contracts.resourceLinksDeleteArgsSchema>
) {
  return providers.storage.createClient().resourceLinks.delete(...args)
}
