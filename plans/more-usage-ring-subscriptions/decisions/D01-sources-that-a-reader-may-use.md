# Sources that a reader may use

## Context

Other tools read some subscriptions from browser cookies, a desktop app's storage or copied sessions.

## Decision

A reader may use, in this order:

1. An address that the provider documents, with a key that the person made for this.
2. The provider's own command line tool, where the person is signed in.
3. An address that is not documented, with the person's own key. It is marked "Unofficial" on the account and in the guide.

An API key that the same provider's tool keeps in its own file may be used only when the person turned on `readSignInFiles` on that machine. It is off by default.

A reader never uses browser cookies, a password store, another program's saved session, or a person's password. It never renews a sign-in that belongs to another program.

## Rationale

This product runs on many people's machines. Copied sessions are a security risk, often break the provider's terms, and stop working without notice.

## Alternatives considered

- **Read cookies after asking.** The person cannot judge what else the cookie allows.

## Consequences

Some subscriptions stay unsupported. The guide lists them with the reason.
