# Loan Tracker

A private control center for paying off loans. Version 2 runs on Cloudflare Pages with a Cloudflare D1
database, behind Cloudflare Access, for one person. The browser-only version 1 (GitHub Pages) is retired;
its last release is v1.16.0.

## What it does

- **Dashboard first:** total owed, what is due and paid this month, anything overdue, every loan's
  debt-free date with and without extras, a balance chart and a yearly schedule (with what is paid back
  for every 1 € borrowed).
- **Monthly budget:** two entries (Stelios and Rena) add up to the budget, split across loans in %. The part
  above each loan's instalment builds up and is paid as that loan's annual extra payment.
- **Extras in a lump month:** cash on hand is split like the budget and filled in as that month's extra payments.
- **Loan control center:** on-track score (normal end 0%, target 100%), months ahead or behind, and the
  budget change needed to finish on target; principal, interest, time and rate tiles; the fixed-rate switch;
  this month's interest/principal split; a chart of the plan, what is paid and the path without extras.
- **Schedule as a ledger:** one line per payment (instalment, extra payment, pay-off) with the balance after
  it. Instalments and extra payments are marked paid separately, each with its date.
- **Export and import** a JSON file. Version 1 backup files are accepted and converted.

## Code

| Path | What it is |
|---|---|
| `src/engine.js` | Payment schedule calculations (unchanged maths from v1, plus "extra paid, instalment due") |
| `src/records.js` | Database records to and from the engine; v1 backup conversion and a cent-by-cent comparison |
| `src/model.js` | Figures the screens show (control center, ledger, budget, yearly totals) |
| `src/components/` | React screens |
| `functions/api/v2/` | Data service on D1, behind the Access sign-in checks |
| `functions/api/state.js` | v1 save service on Workers KV; kept for the sign-in checks and as the source of the one-off move |
| `migrations/` | D1 tables |
| `test/` | `npm test` (Node 24; the data service tests use `node:sqlite`) |

## Run and deploy

- `npm ci`, then `npm run dev` for the screens (the data service needs Cloudflare).
- Cloudflare Pages builds `npm run build:pages` into `dist` on every push. `master` is the live site;
  other branches get locked preview addresses.
- Pages settings: bindings `DB` (D1) and `LOAN_STATE` (KV); variables `ALLOWED_EMAIL`, `ACCESS_TEAM_DOMAIN`,
  `ACCESS_AUD`.
