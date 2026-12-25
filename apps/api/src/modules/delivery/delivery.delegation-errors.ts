/** Thrown inside the delegation transaction when the parent already has its maximum open workers. */
export class OpenChildLimitReachedError extends Error {
  constructor() {
    super('The parent Execution has reached its open worker limit.')
    this.name = 'OpenChildLimitReachedError'
  }
}

/** Thrown inside the delegation transaction when the launcher already has its maximum queued launches. */
export class QueuedLaunchLimitReachedError extends Error {
  constructor(
    readonly queued: number,
    readonly running: number,
    readonly limit: number
  ) {
    super('The launcher has reached its queued launch limit.')
    this.name = 'QueuedLaunchLimitReachedError'
  }
}

/** Thrown inside an attempt transaction when a Brief (or a child moving with it) has a live attempt in another Run. */
export class BriefLiveAttemptInOtherRunError extends Error {
  constructor(readonly briefKey: string) {
    super(`Brief ${briefKey} has a live attempt in another Run.`)
    this.name = 'BriefLiveAttemptInOtherRunError'
  }
}

/** Thrown inside an attempt transaction when placing a Brief tree into a Run that already has a Brief with the same key. */
export class BriefRunKeyConflictError extends Error {
  constructor() {
    super('That Run already has a Brief with the same key.')
    this.name = 'BriefRunKeyConflictError'
  }
}

/** Thrown inside an attempt transaction when the Brief closed before the attempt was created. */
export class BriefClosedError extends Error {
  constructor(
    readonly briefKey: string,
    readonly briefStatus: string
  ) {
    super(`Brief ${briefKey} is closed (${briefStatus}).`)
    this.name = 'BriefClosedError'
  }
}

/** Thrown inside createBrief / updateBrief when, after the family lock, the parent no longer fits the child (moved Run, or a cycle) (R3-B2). */
export class BriefParentChangedError extends Error {
  constructor() {
    super('The parent Brief changed while the Brief was being saved.')
    this.name = 'BriefParentChangedError'
  }
}

/** Thrown inside updateBrief's transaction when structural fields change while a worker is live (S4). */
export class BriefStructureLockedError extends Error {
  constructor(
    readonly briefKey: string,
    readonly fields: readonly string[]
  ) {
    super(
      `Brief ${briefKey} has a live attempt; structural fields (${fields.join(', ')}) cannot change.`
    )
    this.name = 'BriefStructureLockedError'
  }
}

/** Thrown inside attachChildExecutionToBrief when a racing join already bound the child Execution to another Brief (S3). */
export class BriefAttemptConflictError extends Error {
  constructor(
    readonly executionId: string,
    readonly currentBriefId: string,
    readonly targetBriefKey: string
  ) {
    super(
      `Execution ${executionId} is already bound to Brief ${currentBriefId}.`
    )
    this.name = 'BriefAttemptConflictError'
  }
}

export class BriefAttemptRunConflictError extends Error {
  constructor(
    readonly briefKey: string,
    readonly runId: string,
    readonly briefRunId: string | null
  ) {
    super(`Brief ${briefKey} is on Run ${briefRunId ?? 'unassigned'}.`)
    this.name = 'BriefAttemptRunConflictError'
  }
}

/** Thrown inside attachChildExecutionToBrief when the child Execution has already finished (S3). */
export class ExecutionTerminalError extends Error {
  constructor(readonly executionId: string) {
    super(`Execution ${executionId} is already finished and cannot join a Brief.`)
    this.name = 'ExecutionTerminalError'
  }
}
