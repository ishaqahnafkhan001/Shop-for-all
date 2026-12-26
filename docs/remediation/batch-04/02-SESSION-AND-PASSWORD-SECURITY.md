# Sessions and password security

## Password changes and recovery

**EA-02, EA-03 and EA-07.** Account.passwordHash is the credential authority. Password changes authenticate against this hash and check the current user, shop, membership and grant revisions. Both changes and resets use the same transaction writer. Before updating any linked User mirrors, it checks that every User has an exact matching membership or that a platform account has its sole unscoped User. A conflicting link aborts the operation and requires controlled identity review. No recovery path links rows by email.

For customer recovery, the shop subdomain or verified custom domain must resolve to the active membership. Supplied tenant hints must agree. For the central admin form, a merchant with more than one active admin or staff membership must specify the store. The unscoped form permits one unambiguous merchant membership or a platform account with a matching current role and no tenant memberships. Vendor access for billing and verification recovery follows the same eligibility rules as session restoration. Each proof records the account, User, role, shop, membership, staff grant and relevant revisions. No recovery response grants an operational session.

Validly formed requests receive the same acknowledgement before lookup or delivery. The API rate limits these routes. Each target has a one-minute resend interval, five requests per hour and five attempts per code. A six-digit code expires in ten minutes. One exchange removes its hash and creates a 32-byte random reset token with the original expiry. Proofs use the password-reset purpose of SFA_PROOF_KEYS. Removing a retained key rejects outstanding proofs made with it. Old unbound rows cannot match the new scope. Delivery is best effort after the response, so an interrupted process or unavailable mail provider requires retry after cooldown. Delivery and logs contain no reset token.

Completion conditionally claims the live proof inside the transaction. It checks the current authoritative identity and updates the Account hash and authRevision, then updates all explicitly linked User hashes and sessionVersion values, including suspended memberships. A write failure restores the proof and all credential state. Every previous session and recovery proof becomes stale across the account. The customer UI refreshes authentication state and both recovery forms prompt for a fresh login. New passwords are limited to 72 UTF-8 bytes to avoid bcrypt truncation.

## Vendor phone verification

**EA-20.** A pending SMS leaves the existing verified phone intact. The challenge binds the canonical Bangladesh mobile number, purpose, vendor, account, shop, membership, authority revisions and previous verification timestamp. Confirmation consumes it in the same database transaction as the account, owner User and shop verification updates. The partial unique index `unique_verified_phone` applies to verified Account rows, including enrollment. Concurrent claims yield a single owner. Existing noncanonical or duplicate verified numbers need review before enabling the index. No ownership inference or automated reassignment is permitted.

## Local credential evidence

The guarded Node 22 replica-set suite `tests/integration/credential-recovery.integration.test.js` exercises concurrent exchange and consumption, write-after failure injection at each proof/account/User boundary, old-password rejection, generic responses, cross-tenant and stale proofs, platform support recovery, conflicting links and password change with two memberships. It also injects failures after each phone projection, tests wrong-owner and replay rejection, and races two owners for one normalized phone. `tests/password-reset.test.js` covers key retention and retirement, expiry policy and password rules. All delivery uses local test doubles. No production delivery or production index rollout was exercised.

## Session issuance and revocation

Only format 2, issuer shop-for-all, audience web, pinned HS256, bounded expiry and an allowed key ID are accepted. Existing cookies require new login. Every protected request resolves current authority and compares the signed identities, roles and version counters, including the specific grant and profile. Recent authentication comes from explicit password authentication time. Token issue time cannot refresh privileges. Step-up checks the platform actor and password again.

Logout clears the cookie and atomically advances the current User version, invalidating all devices for that workspace. Other memberships remain signed in. Repeated logout with an obsolete token is inert. A write failure reports unavailable revocation. Password rotation instead invalidates the entire account. A revoked login cannot supply checkout authority. A prior proposal also carries the maker's account version under authenticated encryption. Pre-version proposals require review.

Version increments share each supported save or query update. Replacement, update pipelines and identity bulk writes are disallowed. Deleting and recreating an identity changes its bound ID. Restrict raw driver use to approved migrations. Removing a signing key retires every cookie signed with it. See 09 for key handling.
