# Catalog capacity test evidence

On 13 December 2026 the guarded MongoDB runner exercised the live HTTP controllers and real transactions against synthetic tenants on a private loopback replica. The initial seven cases passed. The expanded suite passed **9/9** with no skipped tests. Run `node scripts/runIsolatedMongo.cjs catalog-capacity.integration.test.js` from the backend using the approved local test binary. The integrated regression report supplies the final revision and totals.

The fixture uses the Growth plan's 500-product cap. Each counted resource is a nondeleted product whose status is not Archived. Tests count persisted products independently and inspect the subscription's capacity revision, submission receipts, import receipts, movement history and affected preimages. A revision is a serialization mechanism. Its value does not indicate how many slots are occupied.

|Case|Observed outcome|
|---|---|
|Two creates, one slot|Both transactions reached the subscription write in distinct sessions. One committed. One conflicted. A fresh attempt hit the cap and replay of the winner consumed nothing more.|
|Create against bulk restore|A merchant archive freed one slot. Two independently authorized transactions competed for it. Exactly one effect survived and the count returned to 500.|
|Restore after a successful preview|A new opening consumed the last slot before CSV commit. CSV commit and preview, editor reactivation and bulk undo were denied. The archive, undo marker and import receipt state were unchanged.|
|Mixed CSV|One draft and one archive required one slot. Duplicate submission replayed the receipt. Another archived-only import succeeded at capacity and an attempt to reactivate the archived listing failed.|
|Disconnect in an open transaction|The client closed its socket after the complete request and transactional submission write, before commit. A synthetic legacy reservation marker was expired. A second creator conflicted. The original committed and replayed one product, one opening and one capacity revision.|
|Abort and lost reply|An injected exception after inserting an opening movement rolled back the product, movement and capacity revision. Retrying the same submission and dropping the first real commit acknowledgment resulted in one committed effect.|
|Tenant isolation|A full tenant could not consume a second tenant's capacity. The second tenant could still create. Direct admission rejected a missing transaction and a foreign listing.|
|Reconciliation|Pending, running and failed plan work blocked restored capacity. A completed job allowed a preview for a merchant archive. A plan-owned archive stayed under reconciliation control.|
|Limit change during admission|A synthetic plan limit was reduced after preflight and before the capacity lock. The transaction conflicted before any opening. A fresh retry recognized the reduced cap.|

The race hooks delay the real MongoDB writes and release them together. The disconnect case expires a legacy marker while the authoritative transaction is pending. It does not simulate a TTL worker repairing legacy records. The failed movement and lost reply are explicit fault injections. No external services were invoked. Production concurrency, historical marker reconciliation and restore procedures still need independent acceptance.

## Review follow-up

The final selection has ten cases. A same-file exchange can reactivate an archived product behind a running archival cursor even when its net count is zero. Admission now checks each incoming identity before deciding whether a count is needed. Both preview and commit refused the exchange during a running reconciliation. The operation left no receipt or revision increment. With work complete, the same exchange committed exactly once at 500 slots. Staff report checks separately showed that a grant change revoked the old session. A fresh inventory-only grant could not read analytics, an analytics-only grant could not read the ranking and a fully authorized grant still required a paid tier.
