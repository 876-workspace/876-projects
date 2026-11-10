/** Thrown inside the delegation transaction when the parent already has its maximum open workers. */
export class OpenChildLimitReachedError extends Error {
  constructor() {
    super('The parent Execution has reached its open worker limit.')
    this.name = 'OpenChildLimitReachedError'
  }
}
