import { OPERATOR_LABELS, type ViewOperator } from '@876/projects/views'

/** Display wording only; the stored operator never changes with cardinality. */
export function operatorLabel(
  operator: ViewOperator,
  valueCount: number
): string {
  if (operator === 'is-any-of' && valueCount === 1) return 'is'
  if (operator === 'is-none-of' && valueCount === 1) return 'is not'
  return OPERATOR_LABELS[operator]
}
