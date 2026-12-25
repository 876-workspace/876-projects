# What the device stores

## Context

The owner wants skeletons available offline, so an app shows its interface at once. Invoice holds financial data and Console holds operator data.

## Decision

The device stores one static page per app: theme rules, the frame outline, a skeleton and title for each main destination, and the offline message. It stores no names, counts, permissions, organization, branding, records, page responses or API responses. Records offline and offline changes are out of scope.

## Rationale

The interface gives most of the benefit. Storing records needs per-user encryption, sign-out clearing and conflict rules, and a mistake would show one organization's data to another.

## Alternatives considered

- Store the last page for each address: fastest, but keeps private data after sign-out and can pair old markup with new code.
- Store lists only: the same risks with less benefit.

## Consequences

Offline, a person sees the app and a clear message, not their work. The navigation outline is neutral, because the real items depend on permissions.
