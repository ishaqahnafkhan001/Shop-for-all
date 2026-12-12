# Batch 3A checkout reconciliation

## Authority and recovery

The purchase transaction still owns stock, proof consumption, promotion, quota, consent, inventory and outbox effects. The application records a separate majority checkout attempt just before commit. The shop and key digest, session digest, actor, fingerprint, proposed order, random operation ID and receipt digest must agree. Digest checks detect inconsistent data, not a malicious database administrator. A partial unique active-session index blocks changing the purchase key during uncertainty.

| Evidence | Transition and response |
|---|---|
| Prepared, prior to the server clock deadline | Only the request owner may conditionally move to committing. A sweep leaves an active operation alone. |
| Prepared, elapsed lease, no matching order, intact receipt | Fence the prepared owner using a conditional write. Only this transition proves the old owner can never submit a commit. |
| Known abort before submission or definitive first commit abort | Mark failed for this operation only. The same actor and fingerprint can replace the reservation with a new operation and retain its predecessor ID. |
| Committing, no majority-visible order | Retain pending and the session fence. A timeout, worker restart or missing order cannot establish failure. |
| Exact, majority-visible order | Confirm and return the authorized original receipt. Confirmation is idempotent. |
| Inconsistent receipt or unresolved legacy record | Keep the hold for operational review. No migration infers a purchase from elapsed time. |
| Expired credential | Deny receipt access. Expiration says nothing about whether the purchase committed. |

The restartable worker runs every 15 seconds with a default 20-row batch, a five-second scheduling budget and a 30-second fenced lease. Each database step has its own timeout so the budget may be exceeded by the last step. Unknowns are deferred for five minutes. The read-only GET /api/super-admin/checkout-reconciliation requires platform.reconciliation.view and recent linked authentication. Review the operation and order using authoritative database evidence. No override, deletion or forced resource release is provided. A case that cannot be proven stays held. Alert on age and count before enabling real traffic.

## Customer journey

POST /api/storefront/:subdomain/checkout/recovery uses a fresh authenticated buyer or the matching short-lived HttpOnly recovery cookie. Exact references are optional as a pair. Without references it returns only the most recent authorized attempt within 24 hours. Discovery shows a minimal summary and never clears a possibly unrelated cart. The 24-hour window is an operational choice, not a record retention rule.

When a guest loses the cookie, the /send-otp and /verify-otp subpaths issue and consume a purpose-, shop- and request-bound challenge. Only the verified original shipping number and guest contact digest can discover a summary. Web Storage is optional. CSRF cookies remain required. No order history, address or internal payment fields are returned. This path does not retrofit a contact digest to legacy rows. JWT key rotation invalidates these lookup hashes. Missing old credentials and unsupported records need protected support review. A different new phone session is not evidence that a buyer means to retry the original purchase.

## Reproduction

From the backend in a clean isolated test environment, use node scripts/runIsolatedMongo.cjs checkout-reconciliation.integration.test.js checkout-recovery.integration.test.js and node scripts/runCheckoutElection.cjs. Use the guarded browser runner with checkout-recovery.browser.cjs and storage-disabled-checkout.browser.cjs. The crash harness forks only the preloaded isolated server, verifies a single-use fixture grant and exits without cleanup at preparation, driver commit dispatch and after commit before acknowledgement. The parent may terminate its orphaned synthetic session to shorten server cleanup. It never authorizes application recovery based on the process exit.

The three-member run changes primary and separately suspends replication producers on both owned secondaries for at least 14 seconds. A local write was observable while the majority read was empty. The API reported pending, blocked a repeat and recovered the same order after replication resumed. This exercises loss of majority acknowledgement and is not a physical network partition or regional disaster drill.

See 01 for the migration and restore requirements and 03 for workload evidence. The 50-line, 100-unit and 500-total limits remain provisional.

## Local 3A checkpoint

Five crash, race and authorization cases passed. Both three-member scenarios and both checkout browser journeys passed. The new journey denies both Web Storage getters from checkout through reload. The older checkout and order privacy suites passed 22 cases. The clean backend run at this stage passed 859 cases. These are overlapping targeted and intermediate results, not additional totals. Initial injection runs caught a server clock expression error, a fixture counting mistake and command monitoring enabled too late in the child. The corrected child enables command monitoring when the isolated connection opens. The final crash run passed all five cases in 16.57 seconds. Full candidate verification is recorded in 09. Formal acceptance and production remain blocked.

## 3C review follow-up

A request could disappear before reserve while a browser had already saved its key. Absence alone cannot prove that a delayed request will never arrive. After OTP verification the server now issues an unpredictable key and a 24-hour signed HttpOnly closure capability bound to tenant, key and session. Only an explicit close action after a failed lookup may try to seal an unstarted key. It inserts a terminal record under the same unique ID as the reservation. A delayed request cannot replace that record. An existing purchase, pending reservation or competing write prevents closure. A closure is not authorization to read a receipt. Legacy keys, missing capability cookies and expired grants still need assisted review. Ordinary discovery and status checks never close a key automatically.
