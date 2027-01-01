# Who sees an email address

## Context

Today the machine masks the address before it sends it, and the server accepts only the masked form. With five accounts that start with the same letters, the owner cannot tell them apart.

## Decision

- At level 2 the machine sends the full address over its signed connection. The server stores it encrypted with `secure-field.ts`, with the tenant and the account in the context.
- Only the owner of the account gets the full address, in the app, in `eight76 accounts` and through the API for that person. Everyone else who may see the account gets the masked form. Agents and service keys always get the masked form.
- The app shows it masked until the owner presses "Show". The choice "Always show on this device" stays on that device.
- It is never in a log, a notice, an export for other people, telemetry, an error or a cached summary in the browser.

## Rationale

The purpose is that a person can tell their own accounts apart.

## Alternatives considered

- **Keep only the masked form.** It does not answer the question.
- **Show it without a click.** Screens are shared and photographed.

## Consequences

`displayName` keeps the masked form for other viewers. This replaces the rule of an earlier plan that a full address is never sent.
