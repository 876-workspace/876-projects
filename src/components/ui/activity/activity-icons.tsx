import {
  ArchiveBoxIcon,
  ArrowDownCircleIcon,
  ArrowLeftStartOnRectangleIcon,
  ArrowRightEndOnRectangleIcon,
  ArrowsRightLeftIcon,
  ArrowUpCircleIcon,
  ArrowUturnLeftIcon,
  BanknotesIcon,
  BellAlertIcon,
  BoltIcon,
  BuildingOffice2Icon,
  CalendarDaysIcon,
  ChatBubbleLeftIcon,
  CheckCircleIcon,
  CircleStackIcon,
  ClockIcon,
  Cog6ToothIcon,
  CubeIcon,
  DocumentTextIcon,
  EnvelopeIcon,
  ExclamationTriangleIcon,
  EyeIcon,
  KeyIcon,
  MinusCircleIcon,
  NoSymbolIcon,
  PaperAirplaneIcon,
  PencilSquareIcon,
  PhotoIcon,
  ReceiptRefundIcon,
  ShieldCheckIcon,
  Square3Stack3DIcon,
  TagIcon,
  TrashIcon,
  UserMinusIcon,
  UserPlusIcon,
  UsersIcon,
  XCircleIcon,
  type IconComponent,
} from '../icons'
import { SpinnerRing } from '../components/spinner'
import type {
  ActivityEntry,
  ActivityIconKey,
  ActivityStatus,
  ActivityTone,
  ActivityVariant,
} from './types'

/** The only place an event icon is chosen. Heroicons 24 outline. */
export const ACTIVITY_ICONS: Readonly<Record<ActivityIconKey, IconComponent>> =
  {
    created: DocumentTextIcon,
    updated: PencilSquareIcon,
    sent: PaperAirplaneIcon,
    delivered: EnvelopeIcon,
    viewed: EyeIcon,
    payment: BanknotesIcon,
    refund: ReceiptRefundIcon,
    completed: CheckCircleIcon,
    failed: XCircleIcon,
    warning: ExclamationTriangleIcon,
    reminder: BellAlertIcon,
    plan: Square3Stack3DIcon,
    upgrade: ArrowUpCircleIcon,
    downgrade: ArrowDownCircleIcon,
    price: TagIcon,
    limit: UsersIcon,
    member: UserPlusIcon,
    member_removed: UserMinusIcon,
    sign_in: ArrowRightEndOnRectangleIcon,
    sign_out: ArrowLeftStartOnRectangleIcon,
    security: ShieldCheckIcon,
    key: KeyIcon,
    storage: CircleStackIcon,
    settings: Cog6ToothIcon,
    organization: BuildingOffice2Icon,
    image: PhotoIcon,
    stock: CubeIcon,
    archived: ArchiveBoxIcon,
    restored: ArrowUturnLeftIcon,
    deleted: TrashIcon,
    suspended: NoSymbolIcon,
    converted: ArrowsRightLeftIcon,
    comment: ChatBubbleLeftIcon,
    schedule: CalendarDaysIcon,
    system: BoltIcon,
  }

export const ACTIVITY_TONE_CLASSES: Readonly<Record<ActivityTone, string>> = {
  info: 'text-info',
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-destructive',
  neutral: 'text-muted-foreground',
}

/** The soft disc behind a detailed marker, by tone. */
export const ACTIVITY_DISC_CLASSES: Readonly<Record<ActivityTone, string>> = {
  info: 'bg-info/10',
  success: 'bg-success/10',
  warning: 'bg-warning/15',
  danger: 'bg-destructive/10',
  neutral: 'bg-muted',
}

/** The unfilled circle's border, by tone. */
export const ACTIVITY_CIRCLE_CLASSES: Readonly<Record<ActivityTone, string>> = {
  info: 'border-info',
  success: 'border-success',
  warning: 'border-warning',
  danger: 'border-destructive',
  neutral: 'border-muted-foreground',
}

type StatusAppearance = {
  icon: IconComponent
  tone: ActivityTone
  label: string
  className?: string
}

/** Execution runs show the step status in place of the event icon. */
export const ACTIVITY_STATUS: Readonly<
  Record<ActivityStatus, StatusAppearance>
> = {
  completed: { icon: CheckCircleIcon, tone: 'success', label: 'Completed' },
  failed: { icon: XCircleIcon, tone: 'danger', label: 'Failed' },
  running: {
    icon: SpinnerRing,
    tone: 'info',
    label: 'Running',
  },
  pending: { icon: ClockIcon, tone: 'neutral', label: 'Pending' },
  skipped: { icon: MinusCircleIcon, tone: 'neutral', label: 'Skipped' },
}

/** Routine events read as plain circles, so the icons stand out on the events that matter. */
const ROUTINE_ICON_KEYS: ReadonlySet<ActivityIconKey> = new Set([
  'updated',
  'viewed',
  'delivered',
  'comment',
  'image',
  'settings',
  'schedule',
  'system',
])

export type ActivityMarker =
  | { kind: 'circle'; tone: ActivityTone }
  | {
      kind: 'icon'
      icon: IconComponent
      tone: ActivityTone
      className?: string
    }

/**
 * The only place that decides an entry's marker. Execution steps always show their status icon;
 * a warning or danger entry always shows its icon; other routine events get a plain circle.
 */
export function activityMarker(
  entry: ActivityEntry,
  variant: ActivityVariant
): ActivityMarker {
  if (variant === 'execution' && entry.status) {
    const status = ACTIVITY_STATUS[entry.status]
    return {
      kind: 'icon',
      icon: status.icon,
      tone: status.tone,
      className: status.className,
    }
  }
  const alarming = entry.tone === 'danger' || entry.tone === 'warning'
  if (ROUTINE_ICON_KEYS.has(entry.icon) && !alarming) {
    return { kind: 'circle', tone: entry.tone }
  }
  return { kind: 'icon', icon: ACTIVITY_ICONS[entry.icon], tone: entry.tone }
}
