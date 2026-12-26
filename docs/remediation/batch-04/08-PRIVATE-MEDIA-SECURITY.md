# Asset classification and access

|Asset|Authority and delivery|Lifecycle|
|---|---|---|
|Product images and store branding|Public only after the managed-source, tenant and visibility checks in 08A|Retain referenced originals. Reject foreign or restricted managed IDs.|
|Identity and merchant verification|Owner and authorized compliance review. No inherited access from settings alone.|Private registry by shop, verification and side. Keep historical delivery blocked.|
|Support attachment|Same-shop owner or the ticket creator on staff. Platform readers require support scope. Internal notes require their own permission.|Bound to an existing message and its ticket. Check assignment on every request.|
|Return evidence|Qualified return submission, merchant owner or returns staff read. A guest proof does not grant file reads.|Order, customer and return eligibility precede persistence.|
|Subscription proof|Submitting owner writes, recently authenticated billing reviewer reads.|Encrypted file associated with the payment and tenant-scoped invoice.|
|COD evidence|Finance workflow only, described in 09. No general download endpoint.|Authenticated encrypted immutable entries, separate duplicate namespace.|

## Storage decision

New private files use server-mediated Mongo storage. No provider upload, public URL, presigned redirect or CDN fallback is needed. A private registry document holds the provider, purpose, scope, submitting or proven owner, permitted operation, retention state, key ID, creation time and encrypted bytes. Registry IDs alone do not grant access. Public store media uses a separate service. Live public delivery, prior links and provider deletion require independent sandbox and custody review.

The multipart middleware bounds field, part, file and byte counts before processing. Each file is checked for role and purpose. Images require matching decoded format, bounded pixels and a successful decode. MP4 container boxes and PDF signatures receive bounded structural checks. These checks do not certify malware absence or complete document safety. Complex documents need a qualified content scanning and quarantine process before public rollout.

A staged record contains authenticated ciphertext and a 30 minute deadline. Resource persistence and conditional registry commit share the same transaction. The reference must resolve to the correct asset in that transaction. Failed stages are abandoned and ciphertext removed only while still staged and unreferenced. The worker sweeps up to 25 expired stages on the asset-cleanup interval. A committed record cannot satisfy that predicate. Revocation changes state and revision without deleting evidence. Committed evidence remains held until retention, legal hold, purge authorization and backup expiry are approved. Monitor staging backlog and storage growth.

## Delivery

The short-lived grant MAC covers the immutable scope, actor, session identifier, revision and deadline. The protected route resolves current authority again, rejects expiry or reassignment, checks the live resource reference and verifies authenticated ciphertext before sending bytes. Responses use private no-store, no-referrer, attachment disposition, sandbox and no-sniff. The application logs templates. Edge access logs must redact grant paths and request bodies. Clients use a credentialed fetch that refuses redirects. See 08B for integrations.

Migration 007 only adds registry indexes. Pre-existing URLs remain untrusted and require private export, ownership evidence, isolated content review and separately approved import, followed by revocation, purge and delivery verification at the old provider. No existing external files were accessed or deleted.

The asset lifecycle regression checks a second session, cross-purpose and forged IDs, stale and revoked grants, key retention and removal, altered ciphertext, size and type denials, concurrent revocation, and a staged orphan. Controller tests cover denied uploads, transaction failure and authorized reads. The Chrome download case checks the bytes and redirect behavior. See the execution report for actual results.
