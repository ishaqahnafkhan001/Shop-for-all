# Response privacy

## Read contracts

| Finding | Response boundary | Current authority and response |
| --- | --- | --- |
| EA-01 | Login and session refresh | Customers receive their profile and the shop identifier, name and subdomain. Merchant features, quota counters and subscription records are omitted. Staff permissions on refresh come from the current grant. |
| CO-32 | Vendor inbox and email recipients | Only active, exactly linked identities qualify. An explicit recipient list narrows that set. Empty sets never create broadcasts. Merchant email recipients are current vendor owners. |
| CO-43 | Inventory logs and summaries | Stock fields and tenant-matched product names are returned. Buyer, notes, reasons and idempotency data are excluded from inventory logs. Product joins in inventory reports and recent movement analytics also check the tenant. |
| PL-11 | Platform shop list, detail, mutations and overview | Directory access grants shop identity and status. Billing, domain, audit, abuse, verification, ownership and worker information use separate grants. Restricted audit previews exclude metadata, reasons and actor contacts. Owner search also requires shop management. A platform overview grant cannot read or mutate the SuperAdmin inbox. |
| PL-30 | Support dashboard, queue and ticket detail | Read-all includes assigned access. Support agents see assigned tickets and assigned counts only. Internal notes, assignment history and staff workload each require the corresponding authority. The support response omits raw diagnostics, attachment URLs and provider identifiers. |

## Retained notifications

Every list, count, read, bulk read and deletion is tenant-, recipient- and topic-scoped. Staff need notifications and the current business permission. Order events require orders, customer events require customers, return and refund events require returns, and stock alerts require inventoryRead. Generic system messages and historical broadcasts remain owner-only. Staff see a topic-specific title and destination, never stored free text or arbitrary metadata. A permission change invalidates the prior session. A fresh session cannot access formerly permitted rows. SuperAdmin events are separately projected without stored metadata.

## Local evidence

The guarded Node 22 run combined `response-privacy.integration.test.js`, `credential-recovery.integration.test.js` and `auth-rbac-privacy.integration.test.js`. All 15 cases passed. The response suite exercises actual HTTP routes and synthetic retained rows, including direct mutation requests, an unauthorized topic filter, a revoked grant, a foreign product reference, a SuperAdmin broadcast, unrelated support assignments and both allowed and denied reader roles. This is local evidence for the named paths. It does not verify provider delivery, historical record classification or deployment.

## Inventory delivery recheck

CO-33 had a second delivery path outside the interactive inbox. With no current recipients it could use the environment's administrative sender mailbox. The worker now skips email when there is no linked active owner. The isolated worker test delivers to the correct shop owner, suspends the membership, repeats with a synthetic platform mailbox configured and observes no further send. No real email was sent.
