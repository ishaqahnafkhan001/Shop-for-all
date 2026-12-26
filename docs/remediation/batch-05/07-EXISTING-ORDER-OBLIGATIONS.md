# Existing order obligations

The commercial predicate in services/billing/subscriptionAccessResolver.js works alongside the tenant, identity, resource and purpose checks. The server selects the shop. The allowlist denies unknown actions. Neither possession of an order ID nor an expired term grants operational access.

|Action|Current eligible term|Expired or billing-only hold|Effective cancellation|
|---|---|---|---|
|New checkout and commercial writes|Eligible subject to plan and quota|Deny|Deny|
|Read billing and recover|Authorized merchant|Authorized merchant|Read and controlled review|
|Track an accepted order|Scoped access|Scoped access|Scoped access|
|Cancel, return, request refund|Original eligibility and proof|Same safeguards|Same safeguards|
|Fulfill accepted order|Existing safety checks|Existing safety checks|Hold pending explicit review|
|New courier submission|Production adapter disabled|Production adapter disabled|Hold|

A valid recorded grace or past-due window counts as current coverage through its original cutoff. A future cancellation leaves the original coverage in place through its cutoff. The resolver enforces the cutoff even if the scheduler has stopped. A renewal alone cannot invalidate the original order. The shipment path preserves its exclusive claim, prior uncertainty and explicit cancellation hold. Finance remains subject to its prior authorization, evidence and independent verification requirements. Independent fraud, manual, verification and security restrictions take precedence. Resolving an identity or verification problem requires its own recovery path.

The storefront and merchant route guards call services/billing/orderAccess.js with named operations. Checkout rechecks the term in the transaction. Shipment eligibility re-evaluates fulfillment at its existing provider boundary. The matrix is an additional decision layer. It does not certify every historical order or provider interaction.

Local tests include the action matrix, exact cutoff, expiry and renewal race, rejected payment after cancellation and existing shipment regressions. An isolated merchant browser journey also demonstrates cancellation of a previously accepted COD order after billing expiry, including stock restoration. See [combined verification](12-REGRESSION-VERIFICATION.md). The owner must decide whether cancelled merchants will ever resume fulfillment or buy a replacement term without case review. No automatic resumption was introduced.
