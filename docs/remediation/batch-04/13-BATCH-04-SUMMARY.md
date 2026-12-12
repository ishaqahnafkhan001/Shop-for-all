# Batch 4 acceptance report

**Production remains BLOCKED.** This is a local implementation and regression checkpoint. No finding is VERIFIED. The 35 audit files, 153 original IDs, 108 launch flags, severities, estimates and migration checksums 001–005 are unchanged. CO-05 stays CONTAINED. New orders remain COD only. Exact integer paisa, fractional-paisa rejection, largest-remainder allocation and two-person finance authority are unchanged.

## Local commits and paths

|Checkpoint|Commit|Paths in commit|Coverage|
|---|---|---:|---|
|4A|888d3ab|75|Account, User, membership, grant and support identity, password recovery, invitations, workspace selection, explicit transitions and migration 006|
|4B|e03f5e8|104|Authorization, scoped joins, telemetry, privacy, origin and proxy boundaries, browser state and worker revalidation|
|4C|dbfc64a|106|Private registry, evidence delivery, credential separation, checkout and COD key lifecycle, import validation and migration 007|
|4D|16adb08|15|Server-enforced Mongo roles, offline review, inventory mail recipients, browser fixture and permission regression|

The implementation range changes 264 distinct paths including reports. The [evidence file](verification-results.json) lists changed files at each implementation checkpoint and 248 non-report source hashes. The closing commit adds reports 11, 12 and 13 and the evidence file, and updates the [release gates](../08-RELEASE-GATES.md), [tracker](../09-PROGRESS-TRACKER.md) and [register](../10-ISSUE-STATUS.json).

## Register movement

|Status|Entry|Exit|
|---|---:|---:|
|OPEN|111|87|
|BLOCKED|14|12|
|IN_PROGRESS|7|10|
|CONTAINED|1|1|
|FIXED_PENDING_REVIEW|20|43|
|VERIFIED|0|0|

The [central register](../10-ISSUE-STATUS.json) adds batch04 assessments to 30 records. The [entry review](00-BATCH-03-INDEPENDENT-REVIEW.md) revisits the prior 20 pending findings. Separate observations and release dependencies appear in [12](12-REMAINING-BLOCKERS.md).

- **Newly fixed pending review** includes CO-26, CO-29, CO-31, CO-32, CO-33, CO-43, EA-01, EA-02, EA-03, EA-05, EA-06, EA-07, EA-09, EA-12, EA-16, EA-20, EA-23, EA-25, EA-29, EA-37, FE-20, PL-11 and PL-30.
- **Partial corrections** include EA-10, EA-19 and PL-33. Historical media, reporting and invoice proof custody still need operational review.
- **Blocked despite implementation changes** are EA-11, EA-24, EA-30 and EA-38. Outstanding historical links, provider copies, credential recovery and sign-in restoration need separate evidence. Eight additional findings remain blocked outside this work.

## Evidence and limitations

The [security report](11-SECURITY-REGRESSION-REPORT.md) records backend 866 → 879, admin 67 → 67, Mongo 228 → 276, models 76 → 78, secondary indexes 432 → 437, original P0 13 → 13, Chrome 13 → 17 and replica elections 2 → 2. Both lint checks, all three builds and the isolated workload passed. A real authenticated disposable replica enforced 22 permission denials. Earlier failed checks and exact repeats are retained separately. No hosted CI, external provider verification or Daybreak cloud scan was observed.

The [policy matrix](06-ROUTE-PERMISSION-MATRIX.md) indexes 361 declarations, including the three unmounted purchase order routes, and 1,435 potential database calls in 169 files. These are coverage aids. Indirect filters, broad scheduler scans, platform lookups, document saves, raw driver use and populated references still require review. See [tenant boundaries](05-TENANT-ISOLATION-VERIFICATION.md) and [response contracts](07-RESPONSE-PRIVACY.md).

Isolated cases exercised multi-shop selection, foreign nested references, restricted contact fields, permission revocation, stale worker recipients and denied uploads. Selected denials compared every database collection. Other cases checked the affected documents and provider calls. The full route inventory has no blanket runtime sign-off.

Key rotation tests covered historical reads, missing keys, tampered ciphertext, duplicate rejection across COD key changes and checkout recovery through key retirement. Operational key escrow and a production-equivalent restore still need rehearsal. Finance approval tests used a disposable verifier. No production verifier is qualified.

## Compatibility and operator actions

- Existing unversioned cookies require sign-in. Logout revokes other sessions for the acting workspace. Password rotation applies across the account. Multi-shop merchants choose an eligible workspace, staff enroll via invitation and old links require reissue.
- Migrate only under the guarded procedure with approved backups. Inspect identity conflicts, duplicate verified phones and missing grants before cutover. No historical migration ran outside disposable fixtures.
- Private files use encrypted Mongo storage and one-minute, session-bound grants. Links issued by earlier providers may still work outside the application. Validate storage capacity, content safety, retention, historical revocation and CDN behavior. See [08](08-PRIVATE-MEDIA-SECURITY.md).
- Configure independent keys, preserve the financial equality root and test backup recovery. Approval remains unavailable in production until independent operational evidence verification is qualified. The courier adapter remains disabled. See [09](09-CREDENTIAL-AND-KEY-MANAGEMENT.md).
- Qualify merchant domain forwarding, trusted proxy settings, secure cookies and deployment logs with approved HTTPS hosts. See [10](10-HTTP-AND-BROWSER-SECURITY.md). Offline dependency metadata and synthetic credential matches provide no assurance of a clean advisory or secret scan.

**Recommended Batch 5** covers entitlements, quota consistency, inventory reservations, checkout contention, worker supervision and existing-order obligations through billing transitions. No Batch 5 work, production data access, deployment or push was performed.
