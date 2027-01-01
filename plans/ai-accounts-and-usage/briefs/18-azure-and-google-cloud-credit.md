# Azure and Google Cloud credit

## Objective

Someone with cloud credit sees how much is left and when it ends, with a clear word about how exact that is.

## Scope

New readers `azure-credit.ts` and `google-cloud-credit.ts`, their registry entries, and credit lots in the report and storage.

Read D01, D15 and D18. Phases 16 and 11 come first.

## Requirements

### 1. Credit with an end

A balance in the report can have lots: `{ key, name, amount, remaining, startsAt, endsAt, from }`, with `from` as `reported`, `estimated` or `entered`. The balance is the sum of the lots that have not ended. Lots that end first are listed first. Credit, a paid balance and a plan's allowance are never added together.

### 2. Azure

- It uses the person's own `az` program: `az rest --method get --url <address>`. The daemon never reads the files of `az`.
- Balance: `/providers/Microsoft.Billing/billingAccounts/{account}/billingProfiles/{profile}/providers/Microsoft.Consumption/credits/balanceSummary?api-version=2024-08-01`. Use `estimatedBalance`, which has charges that are not billed yet, and keep `currentBalance` as a detail. Lots and their end dates come from the list of credit lots on the [credits page](https://learn.microsoft.com/en-us/azure/cost-management-billing/manage/mca-check-azure-credits-balance). Read both pages for the version and the fields.
- `connect azure` lists the billing accounts and profiles that the person can see and lets them choose. It names the role that is needed, as Microsoft's page does.
- Only a Microsoft Customer Agreement works. Another kind answers with an error: say "This kind of Azure account does not report its credit. Enter it by hand", and open `accounts add`.
- Whether credit of Microsoft for Startups appears there is not confirmed. Do not promise it in a text.

### 3. Google Cloud

- There is no address for what is left. The billing export in BigQuery shows credit that was used. The person names the export table and enters the size and end of the credit.
- Ask with `bq query --format=json --maximum_bytes_billed=<100 MB>` for the sum of `credits.amount` since the start, per credit name. Show the query and its possible cost before the first run. Run it once a day.
- Remaining is the entered size less what was used, marked `estimated`, with the time of the newest line of the export.
- Without an export, the credit is entered by hand.

### 4. Shown

"$143.20 of cloud credit left, ends 31 March", with "Reported by Microsoft" or "Estimated from your billing export". Cloud credit is never in the ring.

## Out of scope

AWS, spend per cloud service, and the prepaid balance of the Gemini API, for which no address was found.

## Verification

- Azure: several lots, one ended, a negative adjustment, an account of another kind, signed out of `az`.
- Google: no table, no right, a limit of bytes reached, two credits, a credit that ended.
- The command line never holds a secret. Typecheck of every package you touch.

## Deliverables

The code, the migration, the tests, a changeset, and `reports/18-azure-and-google-cloud-credit.md`.
