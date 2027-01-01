# Sources that a reader may use

## Context

Providers offer very different ways to see what is left. Other tools also read browser cookies, a desktop app's storage or copied sessions.

## Decision

Each way to read an account has one class. The class is data in the provider registry and decides whether the reader may run.

| Class | Means | Starts |
| --- | --- | --- |
| `official` | An address or command that the provider documents | When the person allows usage |
| `tool` | The provider's own program, run or reporting by itself, where the person is signed in | When the person allows usage |
| `unofficial` | An address that is not documented, called with the person's own key | Off. Turned on per account, marked "Unofficial source" |
| `entered` | A person types it | Always possible |

Never built, also not as a fallback: browser cookies, a password store, another program's saved session or refresh token, a person's password, and a method that the provider forbids.

An API key that the same provider's tool keeps in its own file may be used only when the person allowed it (`fleet.readKeyFiles`), for the address of that provider.

## Rationale

This product runs on many people's machines. Copied sessions are a security risk, often break terms, and stop working without notice.

## Alternatives considered

- **Read cookies after asking.** The person cannot judge what else the cookie allows.
- **Only official sources.** GLM and Kimi, which many people use, could not be shown.

## Consequences

Devin, Kiro and Alibaba plans are entered by hand for now. The guide lists them with the reason.
