# Private evidence integrations

## Application boundaries

| Purpose | Resource and writer | Authorized reader |
| --- | --- | --- |
| Verification | VendorVerification under the current shop. The vendor owner submits both NID faces as files. | Same-shop vendor owner or a platform reviewer with compliance.documents.view, recent authentication and a reason. |
| Support | SupportTicket and its SupportMessage attachment references. Ticket authorization precedes staging. Closed and cancelled tickets reject replies. | The same-shop owner, same-shop ticket creator or an authorized platform ticket reader. Support agents must still be assigned. |
| Internal support | A distinct purpose bound to an internal SupportMessage. Both internal flag and message type are checked. | The platform internal-note grant is required in addition to ticket access. No vendor grant is issued. |
| Return | ReturnRequest under a delivered order. A scoped verified tracking action or a merchant with returns permission is required. | The same-shop owner or a current staff member with returns permission on the detail route. Public tracking has no read grant for evidence. |
| Subscription payment | PaymentTransaction bound to an eligible invoice and subscription. Only the vendor owner submits payment proof. | A platform reviewer with billing.payments.review and recent authentication through the audited proof endpoint. |

## Upload and transaction behavior

Only bounded multipart fields are buffered in memory. Controllers and services verify the resource before staging storage. The registry validates the actual file content. Images allow JPEG, PNG and WebP up to 5 MiB. Support accepts at most six files and payment accepts one, with PDF also permitted. Return evidence requires one to three images and permits one MP4 up to 15 MiB. Verification requires one front and one back image.

Support ticket and message writes, paired verification documents, return evidence and manual payment screenshots commit their registry references with the resource write. A failed transaction abandons the staged identifiers for cleanup. For payments the eligibility preflight occurs before staging. The transaction checks invoice, amount, subscription and replay conditions again. Staging before opening that transaction makes the durable asset visible in its snapshot. Concurrent return attempts serialize on the order and recheck for an active return before committing.

No provider URL, Cloudinary public identifier or legacy screenshot address is returned as an access fallback. Old verification or payment evidence must be reviewed and independently brought into private custody. Historical public copies, any previously distributed URLs and their provider caches require separate operator reconciliation. These changes do not revoke an old URL at an external provider.

## Browser handling

Grant responses and protected bytes are private and uncached. The admin client accepts the exact relative grant path format and downloads through a credentialed request bound to the configured API origin. It refuses redirects, omits the referrer and checks the response type before creating a temporary browser download. The grant never becomes an anchor, image source, browser navigation or retained client state outside the current record. An expired or unavailable file requires refreshing the record. The admin and storefront return preview hooks cache one object URL per selected file and revoke it on removal or unmount. The downloaded copy remains on the authorized reader’s device.

The application logger emits route templates. Deployment operators must also suppress or redact private grant path parameters in reverse-proxy, edge, tracing and observability systems. The local checks cannot verify deployment infrastructure or third-party caches.

## Local verification

- `private-evidence.integration.test.js` covers all four resource types, unauthorized or invalid requests before storage, failure after staging, legacy delivery refusal, actor-bound byte reads and no-store headers. Its combined guarded run with `billing-hardening.integration.test.js` passed 9 of 9. Its subsequent combined run with `response-privacy.integration.test.js` and `auth-rbac-privacy.integration.test.js` passed 14 of 14.
- `private-evidence.browser.cjs` passed in isolated Chrome with the real admin support UI, loopback API and disposable database. Downloaded PNG bytes matched the synthetic input. A simulated 302 caused no request to the redirect target. No grant token appeared in markup, console output or the checked application logs.
- Both cases in `return-preview-lifecycle.test.js` passed with instrumented object URL and effect doubles. They cover retained selections, removal and unmount for the two return forms.
- Delivery used synthetic files and isolated local storage. No live email, SMS, payment, identity document or provider access was used.
