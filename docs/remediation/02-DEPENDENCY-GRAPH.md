# Delivery dependencies

The letters match the ledger. Edges denote a contract needed for cutover. Investigation, fixtures and compatible schema design can start earlier.

```mermaid
flowchart TD
  V["V · Verification and operations"] --> D["D · Database migrations"]
  V --> T["T · Tenant ownership"]
  T --> A["A · Authorization and identity"]
  T --> M["M · Monetary events"]
  D --> M
  A --> S["S · Entitlements"]
  D --> S
  A --> W["W · Durable effects"]
  D --> W
  S --> C["C · Commerce"]
  M --> C
  A --> C
  C --> L["L · Order lifecycle"]
  W --> L
  W --> F["F · Publishing and clients"]
  A --> F
  C --> R["Launch review"]
  L --> R
  F --> R
  V --> R
```

| Milestone | Entry criteria | Outputs consumed downstream |
|---|---|---|
| Reproducible failures | Clean source, synthetic providers, private replica | CI evidence, destructive-test guard, reference fixtures, pre-change failure list |
| Constraint and scope baseline | Read-only duplicate and expiry inventory, restore rehearsal, tenant reference inventory | Verified indexes, current membership resolver, tenant-qualified repositories |
| Recovery and policy | Authenticated actor and separate recovery routes | Grant table, response projections, fingerprint ownership, block reasons and revocation rules |
| Financial and worker foundations | Approved key namespaces, rounding contract, evidence retention | Versioned money, collection events, outbox, lease owner, deduplication and uncertain-outcome register |
| Commerce cutover | Quote and quota contracts, identity proof, receipt and event schema | Both adapters use one transaction and expose one safe receipt. Include rollback and lost-acknowledgement tests. |
| Fulfillment and return cutover | Stable line IDs, evidence keys and recovery for outstanding jobs | Atomic dispatch claims, inventory movements, delivery and refund corrections |
| Publishing cutover | Scope contract, actor grants, lossless draft migration, outbox delivery | Conditional publish, consistent public revision, cache convergence and conflict recovery |

The P0 changes are interim barriers on existing paths. They can be deployed only after the release gates are met. In particular, approving an order for shipment requires positive collection evidence or an eligible COD balance even if migration is delayed.

## Avoid circular rollout requirements

1. Add optional fields, audit old data and build the migration rehearsal before enforcing new indexes. Keep the old readers available.
2. Bind grants and key namespaces before producing new events. Start consumers in observe-only mode before switching writers.
3. Introduce quote, receipt and immutable line versions together. Existing-order obligations use their historical snapshots independently of current subscription eligibility.
4. Drain old worker versions before enabling new claims. Confirm outcome for each ambiguous provider attempt before retry. Keep the old job payload reader until the backlog is empty.
5. Publish the client revision protocol only after both old and new readers accept the snapshot. Reject stale writers explicitly. Retire old contracts after an observed compatibility window and a restore drill.
