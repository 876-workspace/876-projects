import type { ActiveDeliveryWork } from './delivery-provenance-types'

export function primaryDevelopmentLink(
  links: ActiveDeliveryWork['developmentLinks']
) {
  const rank = (link: (typeof links)[number]) => {
    if (link.kind === 'pull-request') return link.state === 'open' ? 0 : 1
    if (link.kind === 'branch') return 2
    if (link.kind === 'commit') return 3
    return 4
  }
  return (
    links
      .filter((link) => {
        if (rank(link) === 4) return false
        if (!link.url) return link.kind === 'branch'
        try {
          return ['https:', 'http:'].includes(new URL(link.url).protocol)
        } catch {
          return false
        }
      })
      .sort((a, b) => rank(a) - rank(b))[0] ?? null
  )
}
