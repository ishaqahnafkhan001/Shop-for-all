# Authorization contract

Each protected request starts with the authoritative session check in 01 and 02. The access module binds a frozen actor to the request using a WeakMap. Role, platform, capability, recent proof, resource and tenant predicates deny absent or changed bindings. Shop identity comes from a verified membership or independently resolved storefront, never a submitted owner. Public routes have specific handlers. The route index in 06 includes router-level checks. Matching a route never substitutes for resource ownership.

|Operation|Authority|Boundaries|
|---|---|---|
|Public read or observation|Resolved storefront and public projection|Visible catalog, active shop, controlled references. Telemetry cannot assert commercial outcomes.|
|Customer|Current buyer and membership, or specific guest proof|Tenant plus customer on each record. Guest authority is limited to the proven order or checkout.|
|Owner and staff operations|Vendor role, exact grant for restricted functions|Read-only checks of subscription and verification before writes. Existing feature and quota services remain authoritative. Staff never inherit platform powers.|
|Recovery|Specific login, password, verification, billing or support route|Independent password proof, correct tenant role and relevant capability remain required.|
|Existing obligations|Authorized order, cancellation, return and privacy handlers|Fulfilment, cancellation, shipment and return gates continue to apply. Recovery access does not waive a handler restriction.|
|Platform|Platform identity without tenant, named permission, recent authentication where required|Cross-shop administration uses the selected resource and scoped nested references. No merchant impersonation.|
|Finance|Recent verified platform identity, explicit finance list and distinct authorized actors|Repeat authorization inside the transaction. See 09 for independent verification and disputes.|

The operational check reads the current subscription. Missing eligibility fails closed and does not create a new trial. A denied inventory test originally found verification normalization during permission denial. The guard now reads state without writing. The first stale read can retry once. Unavailable state blocks access. Permissions precede inventory processing. This does not reconcile plan definitions, legacy grandfathering, quota counters or provider billing events. Those remain for the entitlement batch.

## Worker boundaries

Shop notifications resolve the current customer inside the order shop and discard queued contact snapshots. Support jobs require the current ticket, tenant, recipient account, active matching profile and live assignment. They send generic text and ignore old links. Campaign delivery rechecks the current sender and customer grant before processing and per recipient, plus the existing feature, consent and worker lease checks. Historical jobs without sufficient binding require review. Revocation cannot retract messages already submitted. The service matrix lists other workers and indirect queries for further review.

Evidence includes direct two-tenant HTTP calls, whole-database denial comparisons, every platform role on plan routes, support worker rejection after reassignment, suspended staff and role restoration, cross-shop invoice rejection and projection tests. See 05 and 07. Local tests cannot certify every dynamic query, hosted proxy or historical job. The route and query inventories are separate lexical views with different coverage and counts.
