export function InsightZeroSummary({ children }: { children: string }) {
  return (
    <p data-slot="insight-zero-summary" className="text-small text-fg-muted">
      {children}
    </p>
  )
}
