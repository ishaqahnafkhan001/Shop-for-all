# Staff enrollment and access changes

Batch 4A addresses EA-05 and EA-23 and the staff portion of the identity transition work. Production remains **BLOCKED**. Independent review and operator acceptance are outstanding.

## Change in authority

At `5ad589c` a merchant could choose a global Account password or submit an existing owner's password to create a shop identity. The support path wrote Account, User, SupportStaffProfile and consumption independently. It queued a URL containing a usable proof. Staff edits could merge a stale User copy into StaffPermission and could create a new grant when a link was missing.

Merchant invitations now capture a normalized recipient email, account ID when present, issuer user, account, membership and their observed authority revisions, issuing shop, immutable VendorStaff role and a strict grant map. The role is fixed by the acceptance service. Merchant-supplied phone, title and note are local profile fields. No merchant-supplied phone becomes an authenticated phone. The merchant never receives a usable proof or a response disclosing the recipient's global account state.

Only the recipient who holds the invitation can inspect their intended shop and email. An existing owner must supply their current global password. The algorithm compares against Account.passwordHash and conditionally guards the same active account, email, hash and nonplatform role inside the transaction. It never resets that account. New owners set a password themselves. A new registration cannot annex an email that became an existing account after issuance. Conflicting legacy links require review. A new membership currently mirrors the authoritative hash into the required legacy User field for schema compatibility. Login authority stays with Account.

## API contracts

All writes use the application's CSRF handling. Inspection and consumption also share an attempt limiter. Bodies reject unrecognized fields. The merchant and recipient use separate sessions.

| Endpoint | Effective actor | Input and result |
|---|---|---|
| POST /api/admin/users | Current VendorAdmin with staff feature and plan capacity | Name, email, role VendorStaff, optional shop profile and boolean grants. Returns 201 with pending status and expiry. Password, orders and tenant selectors are rejected. Reissuing revokes the previous pending invitation for that shop and email. |
| POST /api/auth/staff-invitations/inspect | Mailbox proof | Token in body. Returns only shop name, email and whether a current password is required. |
| POST /api/auth/staff-invitations/accept | Mailbox proof and recipient password | Token and password. Returns 201 with staff user ID and role. Sign in separately. A rejected capacity check returns 403 without consuming the proof. |
| POST /api/support/staff/invitations | Current SuperAdmin | New support account only. Strict supported role, skills, capacity and assignment fields. Existing global accounts cannot be elevated here. |
| POST /api/auth/support-invitations/inspect | Support mailbox proof | Token in body. Returns the intended name, email, support role, skills and expiry. |
| POST /api/auth/support-invitations/accept | Support mailbox proof and new password | Token and password. Returns 201 after account, platform user, support profile, audit and consumption commit. No tenant membership is created. |
| GET /api/admin/users | Current VendorAdmin | Shop-scoped staff with authoritative linked grants and statusRevision. A missing or mismatched grant requires review. |
| PATCH /api/admin/users/:id or /:id/permissions | Current VendorAdmin | Partial strict grants or profile edits. Status changes require an explicit Active or Suspended target and integer expectedRevision. A stale conflicting target returns 409. |
| DELETE /api/admin/users/:id | Current VendorAdmin | Idempotent suspension. This endpoint only removes access. It cannot reactivate a user. |

Staff activation rechecks capacity, membership, current account eligibility and the authenticated merchant. Status changes update membership and user together and advance statusRevision. Repeated identical requests leave the prior state intact. A stale request cannot undo a subsequent transition. PATCH merges only current StaffPermission grants. User and StaffPermission remain in the same transaction, with automatic revocation revisions. Other shops retain their existing account access.

## Transaction and delivery boundaries

- Each 256-bit random proof is stored only as a purpose-specific HMAC using the active SFA_PROOF_KEYS key. Retained keys support bounded overlap. Staff links expire after 24 hours. Support defaults to 24 hours under SUPPORT_INVITATION_TTL_HOURS. The server checks expiry on each lookup and atomically changes pending to accepted. A transaction abort restores the pending state.
- Issuer identity, current privileges and revisions are checked again during acceptance. Conditional version writes force a conflict when those records are changed concurrently. A suspension followed by restoration does not revive the old invitation.
- Pending invitations grant no access and hold no permanent seat. Acceptance reserves through planQuotaReservationService, then rechecks shop, subscription, feature and current active count in the transaction. Shop and subscription version writes serialize competing seat changes. Reservations release after success or failure with bounded expiry if cleanup is unavailable. Commercial plan semantics are unchanged. Coordinating global plan definition edits with in-flight grants remains a dependency for the future entitlement engine.
- Only after invitation creation commits does the mail adapter receive a fragment URL on the configured admin origin. A delivery failure revokes the pending proof and asks the issuer to retry. A crash between commit and delivery can leave an unusable pending grant. Reissuing replaces it. The new flow never queues a plaintext link. The admin page removes the fragment and posts the proof in the request body. No session is issued on acceptance.

## Migration and release constraints

Apply additive migration 006 before enabling creation. It installs unique proof hashes and a unique pending staff invitation per shop and email. No historical accounts, memberships or queue payloads were repaired. Old support links cannot be redeemed. The legacy GET route returns 404 and its queued URL delivery branch is retired. Reissue pending support links after coordinated API and admin rollout. Review existing queue retention and privileged access independently. Production needs an HTTPS ADMIN_APP_URL or ADMIN_URL, a valid proof key ring, trusted transactional mail configuration and a separately qualified delivery path. Review delivery logs, link tracking, cross-instance rate limiting and retention of expired invitation metadata before launch. Avoid reverting to password provisioning during rollback. Disable issuance and reissue after restoring the compatible server and client.

## Evidence

| Coverage | Local evidence |
|---|---|
| Staff and support routes, including old account password preservation, new account, failed permission write, support write boundaries, expiry, cross-purpose use, races, capacity, delivery failure, inactive issuer, stale transition, stale grant, missing grants and key rotation | Node 22 owned replica runner, `node scripts/runIsolatedMongo.cjs staff-management.integration.test.js`, 12 passed. Synthetic addresses and in-memory mail doubles only. |
| Strict payloads, tenant-scoped mutations, staff and support access contracts | `node --test tests/staff-management.test.js tests/support-center.test.js`, 13 passed. |
| Mobile enrollment, sign-in and next-request denial after grant removal | `ecommerce-admin/tests/staff-invitations.browser.cjs` uses the isolated browser runner. See the batch verification results for execution status. |
| Admin source and browser spec | Targeted ESLint and browser spec syntax check passed. |

Implementation spans the backend staff and support controllers, staff invitation and capacity services, StaffInvitation and SupportStaffInvitation models, support notification utilities, auth routes and user validation. The admin App routes, StaffPermissions, SupportCenter and shared SupportInvite page implement the client actions. This report describes local engineering evidence only. No provider or hosting acceptance has been inferred.
