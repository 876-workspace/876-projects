import * as repository from './delivery.repository.js'

/** Read the person of a session, and the recorded creator of its Run. */
export function findExecutionPerson(
  ...input: Parameters<typeof repository.findExecutionPerson>
) {
  return repository.findExecutionPerson(...input)
}

/** Set Run provenance without adopting a closed Run or replacing an existing creator. */
export function setOpenRunCreatorIfMissing(
  ...input: Parameters<typeof repository.setOpenRunCreatorIfMissing>
) {
  return repository.setOpenRunCreatorIfMissing(...input)
}
