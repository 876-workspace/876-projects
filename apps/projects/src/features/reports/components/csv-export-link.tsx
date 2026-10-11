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
  className = 'focus-visible:outline-info rounded-sm text-[12.5px] font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2',
}: CsvExportLinkProps) {
  return (
    <a className={className} href={href} download={download}>
      {label}
    </a>
  )
}
