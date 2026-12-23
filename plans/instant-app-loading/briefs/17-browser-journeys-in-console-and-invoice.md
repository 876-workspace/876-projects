# Browser journeys in Console and Invoice

Issue: INV-679 · Report: `plans/instant-app-loading/reports/17-browser-journeys-in-console-and-invoice.md`

## Objective

The same behaviour is proved for Console and Invoice, with the service worker on, and INV-453's loading journeys are covered.

## Scope

Repository `876-workspace/876`.

- `e2e/loading/`: config, journeys, fixtures
- `apps/invoice/src/lib/clients/e2e-fetch.ts` and its Console equivalent, if one is needed

## Check first

- `e2e/loading/playwright.config.ts` blocks service workers and covers Invoice on desktop. Keep that project: it tests the framework alone. Add new ones.
- `E2E_TEST_MODE=1` builds honour delay and failure headers on Billing reads, and refuse production.
- INV-453 lists the loading journeys wanted for Invoice.

## Requirements

- Add projects for phone Chromium, phone WebKit and desktop Chromium with service workers allowed, for each app.
- Repeat every journey and the stored data test from Phase 16. Share the helpers between the two apps.
- Invoice also needs:

| Journey | Expect |
| --- | --- |
| Open a public form after using Invoice | no shell, no app frame |
| Open a shared document link | the document, no shell |
| Edit an invoice with an update waiting | text kept; no reload until accepted |
| Submit a payment offline | the existing error, input kept, nothing sent later |
| Open an invoice beside its list on a wide screen | the list stays |
| Amounts on first paint | never in another currency or format first |

- Console also needs:

| Journey | Expect |
| --- | --- |
| A person with no Console account | access denied page; no frame skeleton on later visits |
| Move between tabs of an app and an organization | header and tabs stay |
| Enter a workspace | the sidebar changes once, when the page arrives |

- The stored data test uses a fixture with a customer, an amount, a brand name and an operator's email.

## Constraints

- Test accounts and synthetic data only. The test mode must stay impossible in a production build.

## Verification

- Both suites three times in a row, or "not run" with the reason

## Acceptance criteria

- [ ] Every journey runs for both apps in Chromium and WebKit, or has a written reason.
- [ ] No customer, financial or operator data is found on the device.
- [ ] The report lists which of INV-453's journeys are covered.
