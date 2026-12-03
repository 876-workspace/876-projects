# Account names are masked and opt-in

## Context
Fleet lists accounts as config folder names ("agy2", "claude3"). The owner wants account details. Another product was publicly criticised in late 2026 for showing users' account emails.

## Decision
The daemon reads the account email and plan only from non-secret metadata in each harness's sign-in files (never a token field, never `oauth_creds.json`, `antigravity-oauth-token` or `.credentials.json`). It sends a masked name (`ra…@gmail.com`: the first two characters of the local part, then the domain) and a plan label (for example "Max 20x", "Pro", "Google AI Ultra"). The full email never leaves the machine. Sending names is off until the person turns on `fleet.showAccountNames`. Without it, accounts show the harness and plan only.

## Consequences
The account record gets `displayName` and `planLabel`. The ref stays the identity.
