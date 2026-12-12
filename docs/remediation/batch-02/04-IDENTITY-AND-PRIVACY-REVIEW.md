# Batch 2B · Identity and privacy

## Ownership

`services/checkout/checkoutIdentity.js` resolves the authenticated customer by active account, active shop membership and linked tenant customer. Order history and invoice checks repeat that validation. Old claims without current linkage require a fresh login. A verified email match at checkout and delivery is required for private account mail. The worker also checks the job tenant and customer against the persisted order. Staff access remains on separate merchant routes.

A verified phone proves a checkout contact. Guest checkout creates a separate tenant-scoped guest customer with a random undeliverable address and no account or membership. Claiming another buyer’s email never updates their account or transfers a purchase. A merchant sees no placeholder as a delivery address in the new order notification. New guest coupon usage is scoped to the proven contact within the shop. An unverified historical email cannot establish usage attribution. Changing between account and guest identities and shared household phones still require policy review.

Both guest address aliases must agree with the verified number. Authenticated checkout consumes proof for the shipping contact. A different unverified recipient has no tracking grant. The separate tracking and return flows require action-specific authority. A checkout key, guest email or transaction receipt confers no tracking grant.

Guest and unproven historical orders cannot authorize private email. The new receipt job is retained as a durable intent and safely skipped without the required evidence. A marketing request can send a neutral confirmation. Independent review found reversible customer and order identifiers in authenticated confirmation links. The correction now uses a random one-use intent for both customer modes, with legacy signature handling preserved. A confirmed guest address belongs to an orderless subscriber or existing recipient. An expired, unconfirmed address still needs an approved retention cleanup. No historical profiles, orders or queue records were rewritten.

## Public surface

| Purpose | Allowed response |
|---|---|
| Guest purchase and replay | Immutable item, totals, payment state and shipping charge summary without address, tracking, buying price, courier evidence or settlement fields |
| Account purchase and replay | Order identifier, total and success metadata |
| History and invoice | Linked customer only. Summary for the list. Scoped details and masked contact on the invoice |
| Public tracking and returns | Verified action and order, filtered shipment and return summaries, no proof URLs or private correspondence |
| Failures and request logs | Stable codes and server-generated correlation IDs. Template routes replace concrete URLs. Parser and storage errors omit raw messages and stacks |

The fields are constructed explicitly in `services/orderPrivacyService.js`. The scoped query services and customer controllers avoid passing full documents through public routes. Existing logs, third-party proxies, CDN access logs and backups remain outside this verification. The release still needs an operations review of those sinks.

## Storefront

The checkout page, `checkoutRecovery.mjs`, `CheckoutRecovery.jsx` and cart context persist only per-tenant identifiers and a cart signature in session storage. The exact retry payload stays in memory. A status check does not resubmit. A changed payload, expired proof, genuine stock failure and uncertain outcome have distinct feedback. Successful placement survives storage, analytics and navigation exceptions. A full page reload without storage can lose local references. Rotating the application secret invalidates guest recovery. Cross-origin cookie behavior still needs deployed-origin verification.

## Evidence at checkpoint

Node 22 passed 848/848 backend tests including six UI recovery cases. Storefront lint and an isolated Webpack production build passed. MongoDB 7.0.14 passed 28/28 focused tests covering 15 checkout recovery, five identity, seven privacy and one migration case. All 74 model catalogs matched. Early checks found contention retries exhausting under load, mock counters disappearing after their one permitted call, and a synthetic worker lookup using string IDs for a BSON field. The retry logic, instrumentation and typed lookup were corrected. The assertions still require real transaction arbitration, a single effect and successful authorized replay. The full run and any later changes are recorded separately in [05](05-INTEGRATION-REGRESSION-REPORT.md).
