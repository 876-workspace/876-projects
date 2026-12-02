import { ArrowDownFromLine } from '@/components/ui/icons'
import { buttonVariants } from '@/design-system/primitives/button'
import { cn } from '@/lib/utils'

export type CsvExportLinkProps = {
  href: string
  download?: string
  label?: string
  className?: string
}

export function CsvExportLink({
  href,
  download = '',
  label = 'Export CSV',
  className,
}: CsvExportLinkProps) {
  return (
    <a
      className={cn(
        buttonVariants({ variant: 'outline', size: 'sm' }),
        'gap-1.5',
        className
      )}
      href={href}
      download={download}
    >
      <ArrowDownFromLine aria-hidden="true" className="size-3.5" />
      {label}
    </a>
  )
}
