# Key lifecycle and financial authority

All rings are operator-provided JSON with an active ID and a keys map of at most four distinct 32-byte random roots encoded as lower-case hex. IDs use 1–24 letters, digits, underscores or hyphens. Generate independent material in the approved secret manager. Do not commit values or paste them into tickets. HKDF-SHA256 separates the ring name and cryptographic purpose. A missing or malformed required key prevents that operation. Verify the full service configuration before cutover.

|Configuration|Writes and historical reads|
|---|---|
|SFA_SESSION_KEYS|HS256 session with explicit key ID, issuer, audience, expiry, nonce and authority versions. Retained keys validate matching sessions. Remove compromised IDs immediately.|
|SFA_PROOF_KEYS|Distinct keyed invite and password proof digests. Bounded candidate verification for opaque digests. OTP, order access and shipping use versioned proof handling in 09A. No login signing fallback.|
|SFA_CHECKOUT_KEYS|Separate contact, guest replay and unstarted-closure purposes. New values carry an ID. Retained keys recognize matching cookies, contact lookups and exact prior requests. Identity, session digest, payload fingerprint and decision checks still apply.|
|SFA_CHECKOUT_LEGACY_READ_KEY|Optional isolated historical secret for unversioned Batch 3 values only. It must differ from any configured JWT_SECRET. No automatic reuse. Withhold on suspected compromise. Require a fresh proof or manual review after retirement.|
|SFA_ASSET_KEYS|Separate AES-256-GCM file and HMAC grant material. Each ciphertext has its own nonce and authenticated identity, classification and binding. Keep every required content key until all protected records and backups have an approved transition.|
|SFA_COURIER_KEYS|New credential envelopes bind tenant, provider field and environment. See 09A for provider, OTP, marketing and webhook procedures.|
|COD_EVIDENCE_KEYS|AES-256-GCM key ID and unique nonce with associated ledger context, maker version and duplicate namespace. Reading an altered fact or missing key cannot produce a payable fact.|
|COD_EVIDENCE_DEDUP_KEY|Long-lived equality root. Keep it independent of all new encryption keys. New records pin its identifier. Preserve the exact old HMAC scopes, encoding, reference normalization and unique indexes.|
|COD_EVIDENCE_KEY|For a ledger with legacy rows, retain the actual historical encryption root for reads and provision those same bytes as the deduplication root. An authenticated historical sample and namespace check gate new writes. Empty installations use an independent deduplication root and no legacy variable.|
|CSRF_SECRET and STOREFRONT_PROXY_SECRET|Separate request integrity and internal forwarding configuration. Rotate the proxy secret in a coordinated maintenance window. Re-fetch stale CSRF credentials. See 10.|

## Rotation, loss and restoration

1. Inventory required key IDs, writer and reader versions, pending attempts, active sessions, grants, immutable entries, retained backups and recovery deadlines. Persist a signed inventory separately from key material.
2. Provision a new ID on every reader first. Validate recovery of synthetic records in an isolated restore, compare counts and verify decryption, scope, fingerprints and duplicate rejection. Switch the active writer only after reader coverage. Never reuse a key ID for new material.
3. Keep old checkout keys until unresolved attempts have a decision and every supported contact lookup, proof and retry window has closed. Retire abandoned grants explicitly. Login key loss requires reauthentication. Missing history stays on controlled hold. No operator override may infer payment, submit an order again or clear a disputed hold.
4. Restore the encrypted database and separately protected, access-audited key escrow from a compatible point in time. Disable delivery, workers, approvals and writes until schema receipts, binding checks, namespace identity and outstanding holds reconcile. Use fresh login roots after disaster restore to avoid reviving revoked credentials. Record a two-person restore sign-off.
5. Do not modify immutable evidence in place. Historical re-encryption needs separately approved shadow envelopes, independent verification of every association and rollback retaining original bytes and indexes. A compromised equality key needs an approved write freeze, a full dual-namespace duplicate map, conflict adjudication, atomic cutover and rollback rehearsal. A configuration swap alone is prohibited. No such migration ran.

## COD authorization and dispute handling

The maker and checker need different linked platform accounts and users, current BillingAdmin or SuperAdmin authority, verified email, explicit COD_FINANCE_GRANTS entries and recent authentication. Recheck the maker's stored account and session versions in the same transaction as approval. An order selects its tenant. The configured finance grant is platform-wide. There are no merchant or tenant-delegated settlement grants.

Production approval fails closed with FINANCE_VERIFICATION_UNAVAILABLE until an independent verifier is qualified. Matching transcriptions do not authorize settlement. The test double runs only after disposable-replica verification. A production verifier must independently attest the source document, issuer, unique external reference, actual amount and currency, event, order, shop, proposed action, checker, evidence digest and nonce. Require bounded expiry, source authentication, custody, replay protection and an auditable verification receipt. No funds move here.

Disputed and abandoned proposals remain blocked. The restricted resolution design requires a case ID, retained original facts, evidence hold and documented reason. Two newly authenticated authorized finance reviewers must verify the source independently and record a linked disposition. The original maker cannot self-approve. An expiry can trigger review only. Any release or correction must be an independently approved append-only operation with version checks and retained duplicate reservations. No force-close or historical repair endpoint was added.

Local regressions cover duplicate evidence across key changes, legacy equality preservation, tampering, missing keys, unauthorized actors, suspension and restoration, mismatches, rollback, concurrent approvals, refunds and guest recovery through key retirement. Real escrow, historical preflight, provider and operational evidence checks remain outstanding.
