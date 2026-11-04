import {
  fromDbUnixSeconds,
  nullableFromDbUnixSeconds,
} from '../../platform/timestamps.js'
// Direct leaf import: field-values is pure, while the barrel pulls DB-backed modules.
import { readCustomFieldValue } from '../custom-fields/field-values.js'

type Timestamp = bigint | number
type DecimalString = { toString(): string }

export type GoalCustomFieldRow = {
  id: string
  tenantId: string
  key: string
  label: string
  fieldType: string
  options: unknown
  required: boolean
  description: string | null
  position: number
  archivedAt: Timestamp | null
  createdAt: Timestamp
  updatedAt: Timestamp
}

export type GoalCommentRow = {
  id: string
  tenantId: string
  goalId: string
  authorUserId: string | null
  body: string
  clientVisible: boolean
  createdAt: Timestamp
  updatedAt: Timestamp
}

export type GoalEventRow = {
  id: string
  goalId: string
  actorUserId: string | null
  type: string
  fromValue: string | null
  toValue: string | null
  createdAt: Timestamp
}

export type GoalCustomFieldValueRow = {
  id: string
  tenantId: string
  goalId: string
  fieldId: string
  stringValue: string | null
  integerValue: number | null
  decimalValue: DecimalString | null
  booleanValue: boolean | null
  dateValue: Timestamp | null
  selectKey: string | null
  selectKeys: string[]
  updatedBy: string | null
  createdAt: Timestamp
  updatedAt: Timestamp
  field: GoalCustomFieldRow
}

export function serializeGoalCustomField(row: GoalCustomFieldRow) {
  return {
    object: 'projects.goal-custom-field' as const,
    id: row.id,
    tenantId: row.tenantId,
    key: row.key,
    label: row.label,
    fieldType: row.fieldType,
    options: row.options,
    required: row.required,
    description: row.description,
    position: row.position,
    archivedAt: nullableFromDbUnixSeconds(row.archivedAt),
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}

export function serializeGoalComment(row: GoalCommentRow) {
  return {
    object: 'projects.goal-comment' as const,
    id: row.id,
    goalId: row.goalId,
    authorUserId: row.authorUserId,
    body: row.body,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}

export function serializeGoalEvent(row: GoalEventRow) {
  return {
    object: 'projects.goal-event' as const,
    id: row.id,
    goalId: row.goalId,
    actorUserId: row.actorUserId,
    type: row.type,
    fromValue: row.fromValue,
    toValue: row.toValue,
    createdAt: fromDbUnixSeconds(row.createdAt),
  }
}

export function serializeGoalCustomFieldValue(
  row: GoalCustomFieldValueRow
) {
  return {
    object: 'projects.goal-custom-field-value' as const,
    id: row.id,
    goalId: row.goalId,
    fieldId: row.fieldId,
    fieldKey: row.field.key,
    fieldType: row.field.fieldType,
    value: readCustomFieldValue(row),
    updatedBy: row.updatedBy,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}
