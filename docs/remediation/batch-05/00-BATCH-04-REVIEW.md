# Batch 4 entry review

The clean local baseline was f85ae4d on codex/production-remediation. The intake pass read all 100 audit and remediation artifacts including the register and evidence, parsed all JSON, indexed the complete diff from 5ad589c and checked all 248 normalized non-report hashes. These automated checks establish provenance. The implementation review concentrated on the seams below. There was no independent sign-off.

|Commit|Paths|Review focus|
|---|---:|---|
|888d3ab|75|Current identities, session epochs and transactional seats|
|e03f5e8|104|Tenant scope, permissions, forwarding and response purposes|
|dbfc64a|106|Private evidence, encryption versions, guest recovery and COD equality|
|16adb08|15|Real restricted roles and browser transitions|
|f85ae4d|7|Preserved gates and individual pending criteria|

The 153 findings entered with 87 open, 12 blocked, 10 in progress, CO-05 contained, 43 pending and zero verified. Of 108 launch flags, 38 were pending and 70 incomplete. The review retains COD-only sales, exact integer paisa and the original monetary, cancellation and finance constraints. No automatic acceptance or historical repair follows from matching a digest.

|ID|Prior acceptance criterion|Review and regression focus|
|---|---|---|
|CO-01|Shop ownership and counters remain server controlled.|Use server-derived tenant scope and counting for every catalog path.|
|CO-02|Only verified account owners can add to their order history. A guest’s details must remain private.|Keep verified identity separate from guest checkout and tenant history.|
|CO-03|Store a proven contact for tracking. Require separate verification if recipients can differ.|Keep phone proof bound to order recipient and cart before sale admission.|
|CO-04|Authorize replay separately, match a canonical fingerprint and return minimal receipt fields.|Authoritative replay precedes new-sale checks. Only the same actor and input recover.|
|CO-10|Shipped goods cannot be restored as ordinary pending cancellations.|Keep provider handoff and shipment evidence gates ahead of cancellation.|
|CO-11|A vendor can safely cancel an eligible, unshipped failed order once.|Recheck eligible failed orders and idempotent restoration across billing changes.|
|CO-15|All purchased units remain returnable within policy and caps.|Retain per-line caps and test archived restoration and repeated variants.|
|CO-17|Require a terminal financial disposition before closing or allow a controlled recovery.|No change to settlement review or independent two-person evidence approval.|
|CO-26|Imported images satisfy the same scheme, privacy and shop asset checks as individual product edits.|Keep owned image validation on CSV creation and validate inventory at the same boundary.|
|CO-29|Expose only approved media and no plan metadata on every public product surface.|Check public projections and plan visibility independently of stored historical media.|
|CO-31|The same request repeated sets the same state. Identity records agree or the operation rolls back.|Keep explicit target states and account revision fences on staff reactivation.|
|CO-32|Staff receive information allowed by their current business permissions and plan.|Gate equivalent report surfaces with both current permission and feature.|
|CO-33|Only approved recipients for the originating shop receive inventory detail.|Limit alert processing to originating shop and current authorized recipients.|
|CO-41|Once an order exists, there is a durable merchant notification intent with replay protection.|Preserve transactional intent and verify compatible job payloads on replay.|
|CO-43|Inventory-only access should show operational movement fields and the permitted actor role, with customer identity protected.|Retain movement projections without customer contacts for inventory-only readers.|
|CO-44|Retry safe transient transactions or signal a retryable conflict, and only report stock loss after a fresh check.|Keep bounded retries and uncertain-commit reconciliation in contention runs.|
|CO-45|Reject mismatches between line totals, subtotal, discounts, shipping, tax and the final amount.|Preserve accepted paisa totals, deterministic allocation and rejection of fractions.|
|EA-01|Only authorized merchant roles receive business telemetry.|Retain purpose-specific telemetry and staff separation when testing reports.|
|EA-02|Password recovery invalidates prior sessions across memberships and provides a clear logout policy.|Keep token epochs and account revocation independent of billing recovery.|
|EA-03|Exactly one completion can commit and all credential records agree.|Atomic password reset remains independent of quota or lifecycle writes.|
|EA-04|Each rejected verification persists one attempt while registration stays atomic.|Preserve registration proof accounting through job enqueue changes.|
|EA-05|An owner can invite a colleague without setting or knowing their personal password.|Replace advisory staff holds with admission in the acceptance transaction.|
|EA-06|After identification the operator can select one authorized workspace.|Keep explicit workspace selection without inheriting another subscription.|
|EA-07|Each supported role has a documented secure recovery path.|Recovery remains role-specific and separate from commercial permissions.|
|EA-08|Only route templates and approved dimensions enter logs.|No raw credential or receipt fields in new worker diagnostics.|
|EA-09|Production trusts only reviewed application origins and the intended storefront boundary.|Only the disposable launcher sets loopback origins and development keys.|
|EA-12|Only an eligible return retains private evidence.|Keep return eligibility before upload and add explicit obligation checks.|
|EA-13|Unique nonempty domains and slugs are enforced by deployable indexes.|Rerun duplicate and partial-index checks before adding capacity indexes.|
|EA-14|Ordinary startup never alters persistent schema and migration failures preserve prior protections.|Preserve all seven receipt digests and guard fresh development startup.|
|EA-16|A suspended subscription may use only approved recovery functions.|Retest billing-only holds and narrow accepted-order exceptions independently.|
|EA-20|A verified contact is unique under the stated rule and all identity projections agree.|Retain verified-phone uniqueness and do not infer historical identity.|
|EA-23|A grant creates a complete identity once or leaves the invitation usable.|Seat contention must not partially consume an invitation or create an identity.|
|EA-25|All accepted session formats satisfy current revocation requirements.|Retest active and suspended principals after membership changes.|
|EA-26|Invalid JSON and oversized payloads return safe 400 and 413 envelopes with request ID.|Keep existing malformed and oversized HTTP body behavior.|
|EA-29|An open editor recovers from token refresh without losing the operation.|Exercise browser token refresh and cross-origin permission changes.|
|EA-32|In-progress state is distinct from success and failure and the suite confirms it.|Keep interrupted operations distinct from success and failure on replay.|
|EA-37|Only declared storefront and shared identity operations are forwarded and headers are explicitly mapped.|Use existing signed host forwarding and storefront allowlist in development.|
|FE-20|Allocate once per file and release on removal, submission, modal close and unmount.|Keep evidence media preview cleanup independent of commerce decisions.|
|FE-24|A successful order should always clear in-memory cart state and show one confirmation even when storage is unavailable.|Keep accepted-receipt and disabled-storage browser regressions.|
|PL-10|Every plan change requires the same billing grant and recent authentication.|Close residual creation outside the plan transition and preserve recent authorization.|
|PL-11|Return field groups only under the matching permission or a documented support exception.|Do not surface plan work, invoice details or usage through support projections.|
|PL-20|The same idempotent enqueue returns the original compatible job or a defined conflict.|Extend enqueue compatibility from key identity to every effective input.|
|PL-30|A role permitted to read every ticket can load the dashboard and ticket detail while assigned readers remain restricted.|Preserve assignment, role and permission checks for ticket readers.|
