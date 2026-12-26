# Interface assets available offline

## Context

The owner wants the apps to behave like YouTube's: with no connection, the icons, navigation and layout still appear, and only the parts that need the internet are missing.

## Decision

- The stored page includes the app's logo, the icons and labels of its fixed phone dock, and one skeleton per main destination.
- Dock items are ordinary links. Offline, tapping one opens that section's skeleton with the offline message, from the device.
- The sidebar shows neutral shapes, because its items depend on what a person may open.
- App scripts, styles and fonts stay in the browser's own cache, which already keeps them for a year. The service worker does not store a second copy.

## Rationale

Everything needed to draw the stored page is inside it, so it cannot be half missing. Icons as inline drawings cost little.

## Alternatives considered

- Store all scripts and styles in the service worker: they cannot run without a page and its data, and Console removed this after old scripts ran against new pages.
- Remember the sidebar items of the last person: shows one person's access to the next person on a shared device.

## Consequences

Offline, a person can move between empty sections but cannot read records. The stored page keeps its 60 KB limit with icons included.
