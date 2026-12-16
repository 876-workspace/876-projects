type NavigationGroup = { entries: readonly { href: string }[] }

/**
 * Whether the shell shows the usage ring. The Agents entry is in the viewer's
 * navigation only with the delivery module, `delivery.view` and the agents
 * feature on, so it stands in for the access check the summary route makes
 * again; the ring does not depend on the Fleet module. The person can also turn
 * it off.
 */
export function usageRingVisible(
  navigation: readonly NavigationGroup[],
  preferenceOn: boolean
): boolean {
  return (
    preferenceOn &&
    navigation.some((group) =>
      group.entries.some((entry) => entry.href === '/agents')
    )
  )
}
