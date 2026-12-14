type DateValue = bigint | number | null | undefined

export type DependencyDates = {
  plannedStartDate?: DateValue
  plannedFinishDate?: DateValue
}

export type DependencyDateRule = {
  type: string
  lagMinutes: number
}

export function dependencyDateBound(
  rule: DependencyDateRule,
  predecessor: DependencyDates
): { kind: 'start' | 'finish'; bound: number } | null {
  let kind: 'start' | 'finish'
  let date: DateValue
  switch (rule.type) {
    case 'finish-to-start':
      kind = 'start'
      date = predecessor.plannedFinishDate
      break
    case 'start-to-start':
      kind = 'start'
      date = predecessor.plannedStartDate
      break
    case 'finish-to-finish':
      kind = 'finish'
      date = predecessor.plannedFinishDate
      break
    case 'start-to-finish':
      kind = 'finish'
      date = predecessor.plannedStartDate
      break
    default:
      return null
  }

  return date == null
    ? null
    : { kind, bound: Number(date) + rule.lagMinutes * 60 }
}

function shortfall(
  rule: DependencyDateRule,
  predecessor: DependencyDates,
  successor: DependencyDates
): number {
  const bound = dependencyDateBound(rule, predecessor)
  if (!bound) return 0
  const date =
    bound.kind === 'start'
      ? successor.plannedStartDate
      : successor.plannedFinishDate
  return date == null ? 0 : Math.max(0, bound.bound - Number(date))
}

/** An existing violation does not prevent an unrelated or improving edit. */
export function worsensDependencyDates(
  rule: DependencyDateRule,
  before: { predecessor: DependencyDates; successor: DependencyDates },
  after: { predecessor: DependencyDates; successor: DependencyDates }
): boolean {
  return (
    shortfall(rule, after.predecessor, after.successor) >
    shortfall(rule, before.predecessor, before.successor)
  )
}
