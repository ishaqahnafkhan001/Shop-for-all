# Batch 6D · Privacy requests and shop closure

13 December 2026 · FE-21 and PL-23 pending independent review · PL-24 remains blocked

## Privacy inbox

The intake and merchant inbox previously had different plan gates. A permitted customer could submit a request a lower-tier merchant could not see. The client also loaded only the first page. The merchant route, menu and API now require the current tenant role and privacy permission independently of the premium feature flag. The inbox defaults to 20 rows, with validated positive pages, an API limit of 100, type and status filters, a stable requested-time and ID sort, total and remaining counts, and previous and next controls. Changing a filter returns to page one. Changes during paging can move rows. Refresh before final action.

| Actor | Scope |
| --- | --- |
| Authenticated customer | Create an export or deletion request under the linked account, membership, user and shop. Client contact fields cannot substitute for that identity. |
| Authorized shop owner or staff reviewer | Read summaries for this shop, begin a versioned review and record a reason. Staff cannot take over another assigned review. Revoked permission stops subsequent access. |
| Recently authenticated shop owner | Prepare a single shop profile, record verified delivery or decline after review. Sign in again after 15 minutes. No cross-shop export or bulk extraction. |

The review API accepts the current request revision and a reason. The transaction records the assigned reviewer and a strict audit event. Only a processing export with a live identity linked to its original account can produce the allowlisted name, email and phone. The response is private and uncached. A digest records what was prepared. Preparation is distinct from delivery. Completion requires a delivery record reference after preparation. The system records an operator attestation. It cannot independently attest to an external delivery. The profile is a limited shop record. Review any other applicable export scope manually before attesting.

A deletion request moves to retention review. This release provides no deletion, anonymization or account-closure endpoint for the reviewer. Do not mark a held deletion completed. Resolve identity, retention basis and authorization before any future deletion procedure. Preserve immutable financial records. Legacy requests missing their original account binding need separate identity verification and an approved recovery path. No account is inferred from a matching email. These controls do not establish legal compliance.

## Shop closure procedure

Only the reversible order hold is executable here. It is available under Super Admin reconciliation to recently authenticated operators with reconciliation, suspension and restoration authority. Inspect the exact shop and current closure revision. Record a reason and confirm the shop name before pausing sales. The transaction changes the shop and records governance evidence. The sale transaction touches this same shop document, so a concurrent sale either commits before containment or must recheck the hold. Existing orders and their access rules remain in force. Releasing the hold does not grant entitlement or bypass other restrictions.

| Review area | Evidence and next decision |
| --- | --- |
| Intake and ownership | Verify the requester, legal entity, domains and tenant scope. Assign a closure owner and preserve the decision record. Pause new orders while reviewing. |
| Customer obligations | Enumerate pending checkout attempts, unfulfilled orders, tracking, outstanding support and incoming returns. Reconcile ambiguous commits before offering another purchase. Preserve authorized service access. |
| Shipments | Compare active and unknown shipment intents with independently obtained custody evidence. Do not resubmit a parcel or restore disputed stock. |
| Finance | Reconcile verified collections, pending refund reservations, disputed proposals and corrections. Preserve both approvals and private evidence. A closure request cannot settle or waive a debt. |
| Subscription | Obtain the approved effective date, remaining obligations and billing treatment. Do not equate pausing orders with cancellation. Leave the existing subscription unchanged here. |
| People and domains | Inventory staff grants, sessions, custom names, DNS ownership and certificates. Plan authorized revocation and a verified domain release after obligations are reassigned. Prevent accidental reassignment to another tenant. |
| Workers | Inspect pending, leased and externally handed-off work. Drain or cancel only through its typed owner and recorded revision. Check interrupted pages and outstanding AI liability. |
| Export and evidence | Agree on merchant export scope, verify the recipient, record the transfer and protect private evidence. Confirm obligations, backup copies, retention clocks and legal holds for each data class. |
| Final disposition | Require an approved retention schedule, deletion authority, recovery plan and independent sign-off. Decide separately on account closure, anonymization, retained records and any later purge. No automated deletion is enabled. |

To reverse containment, re-read the review revision, verify outstanding restrictions and document the authorization to resume. Release only this hold and verify the result. If the response was lost, inspect the current revision first. Do not roll back to code unaware of active holds while sales are enabled. Reconcile held shops before any deployment reversal.

## Verification

The synthetic integration suite exercises 22 same-shop requests plus a foreign shop, page boundaries, an invalid limit, lower-tier access, a revoked grant, a stale export, a foreign request, a mismatched customer link, fresh owner authentication, limited export, delivery evidence and retention hold. The closure test verifies a visible outstanding order, denied new sale, unaffected second shop, preserved merchant list, required reason, stale revision denial and release. See the return report for first-run corrections and the combined verification report for final browser and deployment gates. Retention, cancellation, export delivery and irreversible closure policy require owner and independent operational review.
