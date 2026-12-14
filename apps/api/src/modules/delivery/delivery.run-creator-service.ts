import * as repository from './delivery.repository.js'

/** Read the active Run's recorded creator for a delegated actor. */
export function findExecutionRunCreator(
  ...input: Parameters<typeof repository.findExecutionRunCreator>
) {
  return repository.findExecutionRunCreator(...input)
}

/** Set Run provenance without adopting a closed Run or replacing an existing creator. */
export function setOpenRunCreatorIfMissing(
  ...input: Parameters<typeof repository.setOpenRunCreatorIfMissing>
) {
  return repository.setOpenRunCreatorIfMissing(...input)
}
