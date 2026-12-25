import type { ResourcePin } from '@876/projects/contracts'

export function InitiativeResources({
  pins,
}: {
  pins: readonly ResourcePin[]
}) {
  return (
    <section aria-label="Resources" className="flex flex-col gap-2">
      <h2 className="text-fg text-small font-semibold">Resources</h2>
      {pins.length === 0 ? (
        <p className="text-fg-muted text-small">No resources are pinned.</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {pins.map((pin) => (
            <li key={pin.id} className="text-small">
              {pin.url ? (
                <a
                  href={pin.url}
                  rel="noreferrer noopener"
                  target="_blank"
                  className="text-info hover:underline"
                >
                  {pin.title}
                </a>
              ) : (
                <span>{pin.title}</span>
              )}{' '}
              <span className="text-fg-muted text-caption">
                {pin.kind === 'internal' ? 'Internal record' : 'Link'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
