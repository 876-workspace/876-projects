import React from 'react'

export const TEMPLATED_DOCUMENT_CSS = `
/* Scoped paper styles shared by browser previews and standalone HTML. */
.d876-doc { box-sizing:border-box; color-scheme:light; line-height:1.5; print-color-adjust:exact; -webkit-print-color-adjust:exact; }
.d876-doc *, .d876-doc *::before, .d876-doc *::after { box-sizing:border-box; }
.d876-doc p, .d876-doc h2, .d876-doc dl, .d876-doc dd, .d876-doc ul { margin:0; }
.d876-doc h2 { font-size:inherit; font-weight:inherit; }
.d876-doc ul { padding:0; list-style:none; }
.d876-doc img { display:block; max-width:100%; }
.d876-doc table { border-spacing:0; }
.d876-doc .d876-doc__text-line {display:block;}
.d876-doc.d876-doc__paper {margin-inline:auto;width:100%;overflow:hidden;background-color:#fff;box-shadow:0 1px 2px 0 rgb(0 0 0 / 0.05);}
@media print { .d876-doc.d876-doc__paper {max-width:none;} }
@media print { .d876-doc.d876-doc__paper {box-shadow:none;} }
.d876-doc .d876-doc__narrow-party-grid {margin-top:1.5rem;}
.d876-doc .d876-doc__narrow-party-grid > :not([hidden]) ~ :not([hidden]) { margin-top:1.5rem; }
.d876-doc .d876-doc__party-grid {margin-top:1.5rem;display:grid;gap:2rem;}
@media (min-width:640px) { .d876-doc .d876-doc__party-grid {grid-template-columns:repeat(2,minmax(0,1fr));} }
.d876-doc .d876-doc__centered-head {text-align:center;}
.d876-doc .d876-doc__spaced-top {margin-top:1rem;}
.d876-doc .d876-doc__head-row {display:flex;flex-direction:column;justify-content:space-between;gap:2rem;}
@media (min-width:640px) { .d876-doc .d876-doc__head-row {flex-direction:row;} }
@media (min-width:640px) { .d876-doc .d876-doc__head-row {align-items:flex-start;} }
@media (min-width:640px) { .d876-doc .d876-doc__right-at-wide {text-align:right;} }
.d876-doc .d876-doc__light-text {color:#fff;}
.d876-doc .d876-doc__powered-by {margin-top:1.5rem;text-align:center;font-size:7pt;color:#9ca3af;break-inside:avoid;}
.d876-doc .d876-doc__accent-band-inner {display:flex;flex-direction:column;justify-content:space-between;gap:1.5rem;padding:1.5rem;}
@media (min-width:640px) { .d876-doc .d876-doc__accent-band-inner {flex-direction:row;} }
@media (min-width:640px) { .d876-doc .d876-doc__accent-band-inner {align-items:center;} }
.d876-doc .d876-doc__band-logo {margin-bottom:0.75rem;width:auto;max-width:12rem;object-fit:contain;object-position:left;}
.d876-doc .d876-doc__strong {font-weight:600;}
.d876-doc .d876-doc__band-contact {margin-top:0.25rem;font-size:1em;line-height:1.5;color:#fff;}
.d876-doc .d876-doc__logo {margin-bottom:1rem;width:auto;max-width:12rem;object-fit:contain;object-position:left;}
.d876-doc .d876-doc__contact {margin-top:0.25rem;font-size:1em;line-height:1.5;}
.d876-doc .d876-doc__heading {font-weight:600;letter-spacing:-0.025em;}
.d876-doc .d876-doc__section-label {font-size:0.85em;line-height:1.3;font-weight:600;letter-spacing:0.025em;text-transform:uppercase;}
.d876-doc .d876-doc__balance-amount {margin-top:0.25rem;font-size:2.2em;line-height:1.2;font-weight:600;letter-spacing:-0.025em;font-variant-numeric:tabular-nums;}
.d876-doc .d876-doc__copy-label {margin-top:0.25rem;font-weight:600;letter-spacing:0.025em;text-transform:uppercase;}
.d876-doc .d876-doc__stamp {position:absolute;top:1rem;right:1rem;transform:rotate(8deg);border:2px solid currentColor;border-radius:0.25rem;padding:0.15rem 0.6rem;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;opacity:0.85;}
.d876-doc .d876-doc__stamp--success {color:var(--success, #15803d);}
.d876-doc .d876-doc__stamp--destructive {color:var(--destructive, #b91c1c);}
.d876-doc .d876-doc__stamp--muted {color:var(--muted-foreground, #6b7280);}
.d876-doc .d876-doc__stack-large > :not([hidden]) ~ :not([hidden]) { margin-top:1.5rem; }
.d876-doc .d876-doc__recipient-details {margin-top:0.75rem;font-size:1em;line-height:1.5;}
.d876-doc .d876-doc__spreadsheet-details {align-content:start;border-radius:0.375rem;border-width:1px;border-style:solid;border-color:#e5e5e5;font-size:1em;line-height:1.5;}
.d876-doc .d876-doc__spreadsheet-details > :not([hidden]) ~ :not([hidden]) { border-top-width:1px;border-top-style:solid; }
.d876-doc .d876-doc__spreadsheet-details > :not([hidden]) ~ :not([hidden]) { border-color:#e5e5e5; }
.d876-doc .d876-doc__details-grid {display:grid;grid-template-columns:1fr auto;align-content:start;column-gap:2rem;row-gap:0.75rem;font-size:1em;line-height:1.5;}
.d876-doc .d876-doc__spreadsheet-row {display:flex;align-items:baseline;justify-content:space-between;gap:1rem;padding-inline:0.75rem;padding-block:0.5rem;}
.d876-doc .d876-doc__detail-value {text-align:right;font-weight:500;font-variant-numeric:tabular-nums;}
.d876-doc .d876-doc__table-scroll {margin-top:2rem;overflow-x:auto;}
.d876-doc .d876-doc__table-bordered {width:100%;border-collapse:collapse;border-width:1px;border-style:solid;border-color:#e5e5e5;font-size:1em;line-height:1.5;}
.d876-doc .d876-doc__table {width:100%;font-size:1em;line-height:1.5;}
.d876-doc .d876-doc__header-cell-bordered {border-width:1px;border-style:solid;border-color:#e5e5e5;padding-inline:0.75rem;padding-block:0.5rem;text-align:left;font-weight:600;}
.d876-doc .d876-doc__header-cell {padding-inline:0.75rem;padding-block:0.5rem;text-align:left;font-weight:600;}
.d876-doc .d876-doc__bordered-row {border-width:1px;border-style:solid;border-color:#e5e5e5;}
.d876-doc .d876-doc__body-cell-bordered {border-width:1px;border-style:solid;border-color:#e5e5e5;padding-inline:0.75rem;padding-block:0.5rem;vertical-align:top;font-variant-numeric:tabular-nums;}
.d876-doc .d876-doc__body-cell {padding-inline:0.75rem;padding-block:0.5rem;vertical-align:top;font-variant-numeric:tabular-nums;}
.d876-doc .d876-doc__totals-position {margin-top:2rem;display:flex;justify-content:flex-end;}
.d876-doc .d876-doc__totals-list {width:100%;max-width:20rem;font-size:1em;line-height:1.5;}
.d876-doc .d876-doc__totals-list > :not([hidden]) ~ :not([hidden]) { margin-top:0.5rem; }
.d876-doc .d876-doc__total-emphasis {display:flex;align-items:baseline;justify-content:space-between;gap:1rem;font-weight:600;}
.d876-doc .d876-doc__numeric {font-variant-numeric:tabular-nums;}
.d876-doc .d876-doc__words {padding-top:0.25rem;font-size:1em;line-height:1.5;}
.d876-doc .d876-doc__summary-space {padding-top:0.5rem;}
.d876-doc .d876-doc__total-row {display:flex;align-items:baseline;justify-content:space-between;gap:1rem;}
.d876-doc .d876-doc__extras {margin-top:2rem;}
.d876-doc .d876-doc__extras > :not([hidden]) ~ :not([hidden]) { margin-top:1.5rem; }
.d876-doc .d876-doc__prose {margin-top:0.5rem;text-wrap:pretty;white-space:pre-wrap;}
.d876-doc .d876-doc__list {margin-top:0.5rem;list-style-type:disc;padding-left:1.25rem;font-size:1em;line-height:1.5;}
.d876-doc .d876-doc__bank-grid {margin-top:0.5rem;display:grid;grid-template-columns:1fr auto;column-gap:2rem;row-gap:0.25rem;font-size:1em;line-height:1.5;}
.d876-doc .d876-doc__qr-code {height:6rem;width:6rem;}
.d876-doc .d876-doc__signature-label {font-size:1em;line-height:1.5;font-weight:600;}
.d876-doc .d876-doc__signature-image {margin-top:0.5rem;height:4rem;width:auto;}
.d876-doc .d876-doc__payment-stub {margin-top:auto;border-top-width:2px;border-top-style:solid;border-style:dashed;border-color:#d4d4d4;padding-top:1rem;font-size:1em;line-height:1.5;break-inside:avoid;page-break-inside:avoid;}
.d876-doc .d876-doc__stub-line {display:inline-block;min-width:10rem;border-bottom-width:1px;border-bottom-style:solid;border-color:#a3a3a3;}

.d876-doc .d876-doc__spaced-bottom { margin-top:2rem; }
.d876-doc .d876-doc__annexure-page {break-before:page;page-break-before:always;}
.d876-doc .d876-doc__signatures {display:flex;gap:2rem;flex-wrap:wrap;}
.d876-doc .d876-doc__signatures > * {flex:1 1 10rem;}
.d876-doc .d876-doc__payment-link {font-weight:600;}
.d876-doc .d876-doc__counter-head {display:grid;gap:1rem;align-items:start;}
@media (min-width:640px) { .d876-doc .d876-doc__counter-head {grid-template-columns:1fr auto 1fr;} }
.d876-doc .d876-doc__split-head {display:flex;justify-content:space-between;align-items:flex-start;gap:2rem;}
.d876-doc .d876-doc__title-center {text-align:center;}
.d876-doc .d876-doc__title-rule {display:block;margin:0.5rem auto 0;height:3px;width:4rem;}
.d876-doc .d876-doc__customer-centered {text-align:center;}
.d876-doc .d876-doc__strip-details {margin-top:1.5rem;display:flex;flex-wrap:wrap;border-top:1px solid #e5e5e5;border-bottom:1px solid #e5e5e5;}
.d876-doc .d876-doc__strip-cell {flex:1 1 8rem;padding:0.5rem 0.75rem;}
.d876-doc .d876-doc__strip-cell + .d876-doc__strip-cell {border-left:1px solid #e5e5e5;}
.d876-doc .d876-doc__strip-cell dt {font-size:0.85em;line-height:1.3;font-weight:600;letter-spacing:0.025em;text-transform:uppercase;}
.d876-doc .d876-doc__panel-details {align-content:start;border-radius:0.375rem;border-width:1px;border-style:solid;border-color:#e5e5e5;font-size:1em;line-height:1.5;}
.d876-doc .d876-doc__panel-details > :not([hidden]) ~ :not([hidden]) { border-top-width:1px;border-top-style:solid; }
.d876-doc .d876-doc__panel-details > :not([hidden]) ~ :not([hidden]) { border-color:#e5e5e5; }
.d876-doc .d876-doc__panel-row {display:flex;align-items:baseline;justify-content:space-between;gap:1rem;padding-inline:0.75rem;padding-block:0.5rem;background-color:#fafafa;}
.d876-doc .d876-doc__totals-position--full {justify-content:stretch;}
.d876-doc .d876-doc__totals-list--full {max-width:none;display:grid;gap:0.5rem 2rem;}
@media (min-width:640px) { .d876-doc .d876-doc__totals-list--full {grid-template-columns:repeat(2,minmax(0,1fr));} }
.d876-doc__density-tight.d876-doc {line-height:1.35;}
.d876-doc__density-tight.d876-doc .d876-doc__table-scroll {margin-top:1rem;}
.d876-doc__density-tight.d876-doc .d876-doc__totals-position {margin-top:1rem;}
.d876-doc__density-tight.d876-doc .d876-doc__party-grid {margin-top:1rem;gap:1rem;}
.d876-doc .d876-doc__top-rule {display:block;height:4px;margin:-0.7in -0.4in 1rem -0.55in;}
.d876-doc .d876-doc__watermark {position:absolute;top:6rem;left:0;right:0;text-align:center;font-size:64pt;font-weight:700;letter-spacing:-0.02em;opacity:0.07;pointer-events:none;white-space:nowrap;overflow:hidden;}
.d876-doc__has-margin.d876-doc.d876-doc__paper {display:grid;grid-template-columns:8.5rem minmax(0,1fr);column-gap:1.5rem;}
.d876-doc .d876-doc__margin-bar {grid-row:1 / -1;grid-column:1;margin:-0.7in 0 -0.7in -0.55in;padding:1rem 0.9rem;color:#fff;overflow:hidden;}
.d876-doc .d876-doc__has-margin > :not(.d876-doc__margin-bar) {grid-column:2;min-width:0;}
.d876-doc .d876-doc__margin-name {font-weight:700;line-height:1.3;overflow-wrap:anywhere;}
.d876-doc .d876-doc__margin-contact {margin-top:0.5rem;font-size:0.85em;line-height:1.4;overflow-wrap:anywhere;}
.d876-doc .d876-doc__approvals {margin-top:2rem;display:grid;gap:1rem;}
@media (min-width:640px) { .d876-doc .d876-doc__approvals {grid-template-columns:repeat(3,minmax(0,1fr));} }
.d876-doc .d876-doc__approval-cell {border:1px solid #e5e5e5;border-radius:0.375rem;padding:0.75rem;}
.d876-doc .d876-doc__approval-role {font-weight:600;}
.d876-doc .d876-doc__approval-line {margin-top:2rem;border-bottom:1px solid #a3a3a3;min-height:1.5rem;}
.d876-doc .d876-doc__approval-date {margin-top:0.25rem;font-size:0.85em;color:#6b7280;}
.d876-doc .d876-doc__footer-contact {text-align:center;}
.d876-doc .d876-doc__centered-head .d876-doc__logo {margin-inline:auto;object-position:center;}
`

export function TemplatedDocumentStyles() {
  return <style dangerouslySetInnerHTML={{ __html: TEMPLATED_DOCUMENT_CSS }} />
}
