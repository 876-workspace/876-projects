# Where navigation feedback comes from

## Context

A tap waits for the server because the router has nothing to show. `loading.tsx` helps only when it was loaded ahead or once the server starts to answer, and a cold Worker takes seconds to do that.

## Decision

Two layers, both drawn from one list of route skeletons that ships with the app:

1. A small store outside React hears the start of every navigation from `onRouterTransitionStart`. The tapped item becomes active at once. If the page has not arrived after 80 ms, its skeleton replaces the old content.
2. Every main section and record has a `loading.tsx` that shows the same skeleton, so the server's first bytes keep the same picture.

A change of filter, search or tab within one record keeps the current content and uses the progress bar.

## Rationale

The first layer needs no server. The second makes the real page take over without a change of shape. One list keeps them the same.

## Alternatives considered

- `loading.tsx` alone: still blank until the server answers or a prefetch has finished.
- Listening for clicks: misses the command menu, shortcuts and Back.
- `useLinkStatus` on each link: reports only for its own link and not after a prefetch.

## Consequences

The skeleton list is part of the main bundle, so it has a size limit (D10). A new main section needs an entry, and a check fails without one.
