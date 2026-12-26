# 09A · Courier credentials and short-lived proof keys

This supplements the key inventory in section 09. All observations here concern local synthetic fixtures. Production rotation, historical records and provider behavior remain unverified.

## Current write and read behavior

| Purpose | Boundary | Rotation behavior |
|---|---|---|
| Merchant Pathao and RedX credentials | `SFA_COURIER_KEYS` via `utils/secretCrypto.js`. HKDF-SHA-256 derives the AES-256-GCM key. Each field gets a random 96-bit IV and 128-bit tag. Additional authenticated data binds envelope version, key ID, shop, credential field and Pathao environment. | The active ID writes. Only explicitly retained IDs decrypt. A missing key, changed field, transferred credential, changed account environment, malformed data or invalid tag stops the operation before provider authorization. |
| One-time codes and resulting grants | `services/identity/proofMac.js` derives distinct `otp-code` and `otp-grant` HMAC keys from `SFA_PROOF_KEYS`. Stored values include a version and authenticated key ID. | Read the named retained key within the original validity window. Resend invalidation accounts for the bounded retained-key set. Expiry, attempts, metadata scope and atomic consumption remain mandatory. |
| Delivery quotes and guest order access | Separate `shipping-quote` and `order-access` purposes under the proof ring. | Shop, order or delivery configuration and expiry checks still apply. Reissue old unversioned quotes or request new order access through normal verification. |
| Resend webhooks | Dedicated provider-issued `RESEND_WEBHOOK_SECRET` and optional `RESEND_WEBHOOK_PREVIOUS_SECRET`. Check signed ID, timestamp and exact raw bytes within five minutes. | Accept either explicitly configured provider key during cutover. Reject malformed signatures, remove the prior key after the documented overlap and verify provider redelivery and event deduplication in a sandbox. |
| Marketing links | `MARKETING_UNSUBSCRIBE_SECRET` with optional `MARKETING_UNSUBSCRIBE_PREVIOUS_SECRET`. The existing two-part link format remains valid. | New links use the active dedicated key. Keep previous unsubscribe links working through an approved opt-out transition. The existing link format and Resend webhook format do not carry a local key ID. |

Both rings use the shared `active` ID and `keys` mapping contract in `services/identity/keys.js`. Supply independent random 32-byte values encoded as lowercase hex, one to four keys per ring. Never reuse ID-to-material assignments, share login secrets or store secret values in runbooks. Only the courier adapter can open saved credentials. Incoming provider validation errors use fixed messages. Configuration responses use masked projections. No local change authorizes production courier dispatch.

## Migration and recovery gate

1. Inventory ciphertext format and key identifiers with counts only, under separately authorized read-only access. Hold malformed, plaintext and unversioned records. Previous automatic fallback to a signing secret makes the original provenance ambiguous.
2. Before cutover, preserve an access-controlled encrypted backup of keys and data with independently controlled recovery access. Record identifiers and approvals separately from key material. Rehearse restoration of the matching key set and data into an isolated, transport-disabled environment.
3. Prefer verified merchant re-enrollment. If a historical conversion is needed, require a separate approved migration with individually established tenant, field, environment and original-key provenance. Never try a list of legacy secrets. Verify the old authenticated value offline, encrypt under the new binding, compare before conditional replacement, and reconcile counts and failures. Keep failures quarantined. No historical reader or conversion ran here.
4. Distribute the next key to readers first, then switch the active writer and check synthetic round trips. Roll back by restoring the prior active ID while retaining both keys. Confirm no live data or retained restoration dependency requires the old version before retirement. A compromised key requires incident review and replacement credentials.
5. For a proof-key cutover, retain the previous key through the longest dependent lifetime and pending operation window. If ownership is uncertain or the ID is retired, require renewed authorization. Never repair a failed proof by reattaching an account.

## Local evidence

`tests/credential-separation.test.js` exercises retained reads, wrong tenant and field, altered envelopes, disabled legacy reads, pre-provider failures, separate proof purposes, exact webhook bytes and long-lived marketing links. `tests/integration/otp-key-rotation.integration.test.js` uses a real disposable replica and races two attempts to consume one grant. The focused registration, notification, shipping, marketing, reporting and COD policy units passed. Provider sandbox behavior, recovery of actual credentials and independent operational acceptance remain open.
