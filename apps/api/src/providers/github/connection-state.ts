/**
 * A connection accepts provider writes only while its repository is enabled and
 * its installation is active. Removal and suspension retain links and history.
 */
export function isConnectionActive(connection: {
  enabled?: boolean
  removedAt?: bigint | number | null
  installation?: { state: string } | null
}) {
  return (
    connection.enabled !== false &&
    (connection.removedAt ?? null) === null &&
    (connection.installation?.state ?? 'active') === 'active'
  )
}
