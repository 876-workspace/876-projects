import type { ReactElement } from 'react'
import type { AppPermissionCatalog } from '@876/projects/shared/core/access/index'
import { cn } from '../../lib/utils.js'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/components/accordion'
import {
  AlertCircle,
  Building2,
  ChartPieIcon,
  CircleStackIcon,
  CreditCardIcon,
  Fingerprint,
  KeyIcon,
  Link2,
  Folder,
  ReceiptText,
  ShieldCheck,
  SquaresPlusIcon,
  Terminal,
  Users,
} from '@/components/ui/icons'

export type PermissionMatrixModule = {
  key: string
  label: string
  permissions: Array<{ key: string; label: string; isDangerous?: boolean }>
}

type ModuleStyle = { icon: typeof KeyIcon; tile: string }

// Module colour is identity, not grant state. Green remains reserved for
// status language and is deliberately absent from this map.
const MODULE_STYLE: Record<string, ModuleStyle> = {
  console: {
    icon: Terminal,
    tile: 'bg-blue-soft text-blue-fg ring-blue-line',
  },
  users: {
    icon: Users,
    tile: 'bg-blue-soft text-blue-fg ring-blue-line',
  },
  organizations: {
    icon: Building2,
    tile: 'bg-violet-soft text-violet-fg ring-violet-line',
  },
  memberships: {
    icon: Link2,
    tile: 'bg-violet-soft text-violet-fg ring-violet-line',
  },
  apps: {
    icon: SquaresPlusIcon,
    tile: 'bg-teal-soft text-teal-fg ring-teal-line',
  },
  roles: {
    icon: ShieldCheck,
    tile: 'bg-amber-soft text-amber-fg ring-amber-line',
  },
  team: {
    icon: Fingerprint,
    tile: 'bg-pink-soft text-pink-fg ring-pink-line',
  },
  storage: {
    icon: CircleStackIcon,
    tile: 'bg-blue-soft text-blue-fg ring-blue-line',
  },
  reports: {
    icon: ChartPieIcon,
    tile: 'bg-amber-soft text-amber-fg ring-amber-line',
  },
  billing: {
    icon: CreditCardIcon,
    tile: 'bg-violet-soft text-violet-fg ring-violet-line',
  },
  requests: {
    icon: ReceiptText,
    tile: 'bg-blue-soft text-blue-fg ring-blue-line',
  },
  customers: {
    icon: Users,
    tile: 'bg-blue-soft text-blue-fg ring-blue-line',
  },
  tasks: {
    icon: ReceiptText,
    tile: 'bg-violet-soft text-violet-fg ring-violet-line',
  },
  teams: {
    icon: Users,
    tile: 'bg-violet-soft text-violet-fg ring-violet-line',
  },
  categories: {
    icon: SquaresPlusIcon,
    tile: 'bg-teal-soft text-teal-fg ring-teal-line',
  },
  priorities: {
    icon: AlertCircle,
    tile: 'bg-pink-soft text-pink-fg ring-pink-line',
  },
  invoices: {
    icon: ReceiptText,
    tile: 'bg-blue-soft text-blue-fg ring-blue-line',
  },
  estimates: {
    icon: ReceiptText,
    tile: 'bg-violet-soft text-violet-fg ring-violet-line',
  },
  items: {
    icon: Folder,
    tile: 'bg-amber-soft text-amber-fg ring-amber-line',
  },
  payments: {
    icon: CreditCardIcon,
    tile: 'bg-violet-soft text-violet-fg ring-violet-line',
  },
  'payment-methods': {
    icon: CreditCardIcon,
    tile: 'bg-violet-soft text-violet-fg ring-violet-line',
  },
  sales: {
    icon: ChartPieIcon,
    tile: 'bg-blue-soft text-blue-fg ring-blue-line',
  },
  catalog: {
    icon: Folder,
    tile: 'bg-blue-soft text-blue-fg ring-blue-line',
  },
  subscriptions: {
    icon: Link2,
    tile: 'bg-blue-soft text-blue-fg ring-blue-line',
  },
  purchases: {
    icon: Folder,
    tile: 'bg-amber-soft text-amber-fg ring-amber-line',
  },
  vendors: {
    icon: Building2,
    tile: 'bg-violet-soft text-violet-fg ring-violet-line',
  },
  banking: {
    icon: CircleStackIcon,
    tile: 'bg-teal-soft text-teal-fg ring-teal-line',
  },
  currencies: {
    icon: CircleStackIcon,
    tile: 'bg-violet-soft text-violet-fg ring-violet-line',
  },
  taxes: {
    icon: ReceiptText,
    tile: 'bg-pink-soft text-pink-fg ring-pink-line',
  },
  dashboard: {
    icon: ChartPieIcon,
    tile: 'bg-blue-soft text-blue-fg ring-blue-line',
  },
  settings: {
    icon: KeyIcon,
    tile: 'bg-slate-soft text-slate-fg ring-slate-line',
  },
  'request-forms': {
    icon: ReceiptText,
    tile: 'bg-teal-soft text-teal-fg ring-teal-line',
  },
  notes: {
    icon: ReceiptText,
    tile: 'bg-amber-soft text-amber-fg ring-amber-line',
  },
  reminders: {
    icon: AlertCircle,
    tile: 'bg-amber-soft text-amber-fg ring-amber-line',
  },
  events: {
    icon: ReceiptText,
    tile: 'bg-violet-soft text-violet-fg ring-violet-line',
  },
  calendars: {
    icon: ReceiptText,
    tile: 'bg-blue-soft text-blue-fg ring-blue-line',
  },
  'my-work': {
    icon: Fingerprint,
    tile: 'bg-violet-soft text-violet-fg ring-violet-line',
  },
  'pre-alerts': {
    icon: AlertCircle,
    tile: 'bg-pink-soft text-pink-fg ring-pink-line',
  },
  packages: {
    icon: Folder,
    tile: 'bg-blue-soft text-blue-fg ring-blue-line',
  },
  manifests: {
    icon: ReceiptText,
    tile: 'bg-teal-soft text-teal-fg ring-teal-line',
  },
  deliveries: {
    icon: Folder,
    tile: 'bg-amber-soft text-amber-fg ring-amber-line',
  },
  warehouse: {
    icon: Building2,
    tile: 'bg-violet-soft text-violet-fg ring-violet-line',
  },
}

const FALLBACK_STYLE: ModuleStyle = {
  icon: KeyIcon,
  tile: 'bg-muted text-muted-foreground ring-border/60',
}

/** Adapts an `@876/core/access` catalog into matrix modules. */
export function matrixModulesFromCatalog(
  catalog: AppPermissionCatalog
): PermissionMatrixModule[] {
  return catalog.modules.map((module) => ({
    key: module.key,
    label: module.label,
    permissions: module.permissions.map((permission) => ({
      key: permission.key,
      label: permission.label,
      isDangerous: permission.isDangerous,
    })),
  }))
}

export function PermissionMatrix({
  modules,
  held,
  emptyLabel = 'No permissions are defined.',
}: {
  modules: PermissionMatrixModule[]
  /** The effective permission keys this subject holds. */
  held: readonly string[]
  emptyLabel?: string
}): ReactElement {
  const heldKeys = new Set(held)
  if (modules.length === 0)
    return <p className="text-muted-foreground text-sm">{emptyLabel}</p>

  return (
    <Accordion multiple className="border-line w-full border-b">
      {modules.map((module) => {
        const { icon: Icon, tile } = MODULE_STYLE[module.key] ?? FALLBACK_STYLE
        const granted = module.permissions.filter((permission) =>
          heldKeys.has(permission.key)
        ).length
        return (
          <AccordionItem
            key={module.key}
            value={module.key}
            className="border-line not-last:border-b"
          >
            <AccordionTrigger className="hover:bg-muted/40 items-center gap-3 px-6 py-3 hover:no-underline">
              <span className="flex min-w-0 flex-1 items-center gap-3">
                <span
                  className={cn(
                    'flex size-8 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset',
                    tile
                  )}
                >
                  <Icon className="size-4" />
                </span>
                <span className="text-foreground truncate text-sm font-medium">
                  {module.label}
                </span>
                <span className="text-muted-foreground ms-auto shrink-0 pe-1 font-mono text-[0.6875rem] tabular-nums">{`${granted}/${module.permissions.length}`}</span>
              </span>
            </AccordionTrigger>
            <AccordionContent className="bg-muted/10 px-6 pt-3 pb-5">
              <div className="flex flex-wrap gap-2">
                {module.permissions.map((permission) => {
                  const isHeld = heldKeys.has(permission.key)
                  return (
                    <span
                      key={permission.key}
                      title={permission.key}
                      className={cn(
                        'inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors',
                        isHeld
                          ? 'border-border bg-background text-foreground shadow-2xs'
                          : 'border-border/40 bg-muted/20 text-muted-foreground/40 line-through'
                      )}
                    >
                      {permission.label}
                      {permission.isDangerous ? (
                        <AlertCircle
                          aria-label="Dangerous permission"
                          className="text-destructive size-3.5"
                        />
                      ) : null}
                      <span className="sr-only">
                        {isHeld ? 'Granted' : 'Not granted'}
                      </span>
                    </span>
                  )
                })}
              </div>
            </AccordionContent>
          </AccordionItem>
        )
      })}
    </Accordion>
  )
}
