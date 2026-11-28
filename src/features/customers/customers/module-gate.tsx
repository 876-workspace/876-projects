import type { ReactNode } from 'react'

export function isCustomersModuleEnabled(
  enabledModules: readonly string[] | undefined
): boolean {
  return enabledModules === undefined || enabledModules.includes('customers')
}

export function isModuleDisabledCode(code: string | undefined): boolean {
  return code === 'projects/module-disabled' || code === 'projects/forbidden'
}

export function CustomersModuleDisabled({
  message,
}: {
  message?: string
}): ReactNode {
  return (
    <div
      role="status"
      data-testid="customers-module-disabled"
      className="text-muted-foreground rounded border p-6 text-sm"
    >
      <p className="text-foreground font-medium">
        Customers module is disabled
      </p>
      <p className="mt-1">
        {message ??
          'Enable the Customers module in organization settings to view clients, engagements, and project links.'}
      </p>
    </div>
  )
}
