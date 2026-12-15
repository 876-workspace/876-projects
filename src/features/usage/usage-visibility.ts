type NavigationGroup = { entries: readonly { href: string }[] }

/**
 * Whether the shell shows the usage ring. The Fleet entry is in the viewer's
 * navigation only with `delivery.view` and the agents feature on, so it stands
 * in for the fleet access check the summary route makes again; the person can
 * also turn the ring off.
 */
export function usageRingVisible(
  navigation: readonly NavigationGroup[],
  preferenceOn: boolean
): boolean {
  return (
    preferenceOn &&
    navigation.some((group) =>
      group.entries.some((entry) => entry.href === '/fleet')
    )
  )
}
