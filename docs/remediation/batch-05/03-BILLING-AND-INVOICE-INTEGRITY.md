# Invoice integrity and payment review

The merchant and platform creation routes use a real active VendorPlan, canonical ID and slug, server label, explicit monthly or yearly cycle, BDT and exact positive integer paisa. A new quote snapshots the plan revision, quote format and timestamp. The existing three-day merchant payment window also supplies the default administrator deadline. An explicitly supplied deadline must be in the future. Unknown, inactive and mismatched selections fail. Merchant choices, public pricing and landing-page structured data use available records. The page no longer substitutes built-in prices on a catalog failure.

## Purchase boundaries

- An existing term can keep its own definition after retirement. New quotes, platform switches and payment review require an available plan. An invoice transaction touches the selected catalog record to serialize price and retirement changes. A changed revision at review requires resolution.
- Lower-tier purchase, prepayment against an unresolved scheduled downgrade and purchases through cancellation are held. No proration or advance settlement rule was inferred. A retained selection stays with its downgrade. A billing-only expiry can be recovered by an eligible renewal.
- An administrator can change a current unsubmitted quote's notes and future deadline under a revision check. Price, cycle and plan are fixed at issue. Submitted invoices are frozen. The unique provider and transaction reference are checked against a digest including actor, tenant, invoice, amount, sender and uploaded proof content. Changed input conflicts. Proof stays in the Batch 4 private registry.
- Submission commits the attempt, review state, proof binding and notification jobs together. Approval compares the current invoice and payment identity, amount, currency, catalog revision and terms digest. A proof submitted on time can be reviewed later. Settlement, dates, plan work and audit intent share one transaction. Rejection cannot undo cancellation or create a new grace period.

## Evidence and operational limits

The isolated billing, lifecycle, platform, private evidence and tenant suites passed 27 of 27. Scenarios included simultaneous submissions, forged ownership, altered cycle, changed price, stale deadlines, mismatched labels, retired plans, missing subscription, lower-tier bypass, proof access, denied edits, audit rollback, cancellation, expiry and repeated approval. Positive renewal fixtures now request their current tier. A dedicated negative test exercises the former Pro to Starter bypass.

Earlier unversioned invoices and incomplete pending attempts require separate review. Do not fabricate snapshots or silently replace historical references. Resolve paid-ahead or retired-tier exceptions with the owner before any manual migration. Tests used disposable fixtures only. There was no external verification, financial movement, production finance approval or historical rewrite. Independent acceptance remains outstanding.
