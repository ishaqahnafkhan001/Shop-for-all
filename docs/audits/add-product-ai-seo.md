# Add Product audit · AI and SEO

[Latest results and 19 live AI samples after the Catalog and Add Product fixes](add-product-catalog-retest.html)

## Initial fixes and retest · 28 December 2026

All ten original findings have fixes in the local working tree. The original observations and screenshots below describe the earlier build. Existing product URLs are preserved. No live listings or AI credits were used.

| Finding | What changed | Retest |
| --- | --- | --- |
| 1. Accidental publishing | AI review opens outside the form and blocks submission while open. | Enter in each single-line editor and a direct form submit produced zero product requests. Escape discarded the review. |
| 2. Seller corrections | Benefits use one editable pair of fields. Undo keeps later changes. | The next request included “Hand wash only.” Undo preserved the edited benefit, size and note. An incomplete benefit blocked save. Clearing both fields removed it from the public response. |
| 3. Search offers | Product structured data uses the initially displayed variant and the confirmed public brand. | The original example now shows RED, ৳500, out of stock. A pricing hold produces no offer. A genuine zero sale price still works. Private seller facts remain excluded. |
| 4. Limits and score | The form, AI review and server share limits. The score is labeled **Listing completeness**. | SEO titles over 70, descriptions over 170, alt text over 160 and new slugs over 80 fail validation. A 165-character description is valid. |
| 5. Search preview | The preview uses the storefront title rules, verified domain and visibility settings. New canonical URLs remain provisional. | The Bangla sample saved at `/products/nil-sutir-shari` and returned HTTP 200. Tests covered verified and unverified domains, drafts, scheduled and hidden listings, and unchanged legacy URLs. |
| 6. Weekly AI credits | The review identifies fields filled from product details. Mixed results release the weekly credit. | A missing SEO description produced a mixed result. Repeating the request reused the result with zero credits consumed. |
| 7. Model matching | Research checks model identifiers including punctuation. | A citation for X10 could no longer support X10+. Tests also covered underscores and number signs. |
| 8. Language | Each requested SEO field is checked. Bangla templates preserve product names and localize labels. | A Bangla description with English SEO triggered a fallback. Applying the result populated Bangla SEO and image alt text. |
| 9. Photos and variants | Each AI action optimizes photos before upload. The API distinguishes oversized images from oversized form fields. | A 5.5 MiB PNG worked. Chromium generated content with 144 variants and no photos. The API accepted 500 variants plus 20 long Bangla notes and 20 specifications. |
| 10. Stock permissions | Restricted staff see an explanation and read-only opening stock. | A staff member saved a draft with zero stock. Both default and variant quantities were disabled. |

**1,321 tests passed with zero failures or skips.** The run included 131 admin tests, 1,124 backend and shared rendering tests, 57 product and AI integration tests, and 9 Chromium tests. Both lint checks, the admin build, and the storefront Webpack and Turbopack builds passed.

**Verification** used Node 22, an isolated MongoDB 7 replica, and Chromium. AI provider responses, research results and media hosting were simulated. The checks cover request handling, content review, saving, public API output and storefront metadata. Live provider quality and search indexing remain unverified. The changes have not been deployed.

[Browser regression](../../ecommerce-admin/tests/product-ai-seo.browser.cjs) · [Admin SEO tests](../../ecommerce-admin/tests/product-seo.test.mjs) · [AI integration tests](../../ecommerce-backend/backend/tests/integration/ai-attempt-budget.integration.test.js) · [Structured data tests](../../ecommerce-backend/backend/tests/product-structured-data.test.js)

---

## Original audit before fixes

**28 December 2026, Bangladesh time** · Admin → Products → Add Product · `add-bangla` at `f8efa1b`

**Recommendation — fix the publishing and editing defects first.** In Chromium, pressing Enter inside the AI review window published a valid listing without a click on Apply or Save. In a separate test, a care instruction that the seller cleared appeared in the public product response. Both were reproduced in a disposable store.

**Until those fixes ship**, select **Draft** before opening AI review. Use the buttons in the review window. Remove an unwanted benefit with the row’s delete button. Reopen the saved draft and verify the wording, price, stock, URL and SEO fields before publishing.

## What works

- **Photo-first creation** worked at a 390 px mobile width. Starting with one image and no title filled the title, description and image alt text after Apply. This action leaves SEO for a separate step. The assistant can use up to three photos, cover first.
- **Generate SEO** uses the AI service. **Generate from product info** is a local shortcut that fills blank SEO fields without spending a credit. It preserves existing values. After changing the category, a second click kept the old SEO title while showing a success message. Labeling this button “Fill empty SEO fields” would make that behavior clearer.
- **Saving and publication** preserved valid SEO titles, descriptions and alt text in the public product API. The storefront uses the saved SEO fields, with product text as a fallback. It also builds canonical links, social metadata and product structured data.
- **Access and recovery** have automated coverage for staff permissions, weekly allowances, repeat requests, failed saves, photo recovery and duplicate submissions. The local AI configuration passed its offline checks for a key, spending policy and accounting version. Provider access and actual output quality remain unverified.

## Highest priority

### 1. Enter in the AI editor can publish a product

**Reproduced in Chromium.** Fill the required fields and add a photo. Leave the default status at Published. Choose **Generate all content → Edit suggested wording before Apply**. Change a specification value and press Enter.

The browser submitted one product creation request and returned to the catalog. The database stored **Published**, and the public product endpoint returned **HTTP 200**. The listing contained the original description and no proposed specifications. The seller never clicked Apply or Save.

**Fix** — Put the review dialog outside the product form and block the parent submit while the dialog is open. Test Enter in every single-line suggestion input. Expect zero product requests and an open review dialog.

[Screenshot immediately before Enter](add-product-evidence/ai-review-before-enter.png) · [Product form](../../ecommerce-admin/src/pages/dashboard/products/AddProduct.jsx#L613) · [Suggestion inputs](../../ecommerce-admin/src/components/products/ProductSuggestionEditor.jsx#L12) · [Default status](../../ecommerce-admin/src/pages/dashboard/products/AddProduct.jsx#L105)

### 2. Corrected or cleared AI claims can return

**Reproduced through the public API.** After applying “Machine wash on a gentle cycle.”, I changed the reason to “Hand wash only.” and generated SEO. The next writing request contained the old instruction and omitted the correction. I then closed the review, cleared the reason and saved. The product API returned the original machine-wash instruction.

The editor keeps the same benefit in two pairs of fields, `point/reason` and `title/value`. They can disagree. A second defect affects Undo. I edited a benefit, a size and a note after applying AI suggestions. **Undo last AI apply** removed all three edited rows because the undo history shared the same mutable objects.

**Fix** — Keep one editable representation, convert it only at the API boundary, and treat an explicitly cleared value as empty. Update rows immutably and keep an independent copy for Undo. Verify that the next AI request, saved record and public response all reflect the seller’s last edit.

[Row editing](../../ecommerce-admin/src/pages/dashboard/products/AddProduct.jsx#L420) · [Save conversion](../../ecommerce-admin/src/utils/productContentRows.js#L18) · [AI input](../../ecommerce-backend/backend/services/products/productContentAiService.js#L194) · [Undo](../../ecommerce-admin/src/utils/aiOperationState.js#L54)

### 3. Search metadata can describe a different offer

**Reproduced with a product created in the admin panel.** I saved two variants, fetched the public product, then ran the storefront’s display and JSON-LD functions against that same response.

| Source | SKU | Price | Availability |
| --- | --- | ---: | --- |
| First variant and initial shopper selection | RED | ৳500 | Out of stock |
| Second variant | BLUE | ৳800 | 3 available |
| Structured data for search engines | RED | ৳800 | In stock |

The structured data combines the first SKU, the first sellable variant’s price and the total stock. A separate simulated pricing hold with a null final price produced an in-stock offer at ৳0. The brand also defaulted to the shop name even though the seller entered Acme.

**Fix** — Build each offer from one variant, using its own price, SKU and availability. Omit an offer while pricing is on hold. Use a confirmed public brand or omit it. Keep the seller’s private facts object out of the public response.

[Price selection](../../ecommerce-backend/backend/services/sales/scheduledSaleService.js#L454) · [Public fields](../../ecommerce-backend/backend/services/publicProductSerializer.js#L151) · [Shopper selection](../../packages/storefront-renderer/normalizeProduct.js#L113) · [Product JSON-LD](../../ecommerce-storefront/src/lib/seo.js#L623)

## SEO guidance and validation

### 4. A 100/100 score can accompany a rejected save

The score measures completion, including price, stock and category. It accepts product text as a fallback and checks whether SEO text exists. In the browser, the length hints warned that fields were too long while the score still read **100/100**. Save returned to the catalog, then the API rejected the title with **HTTP 400**. The server validator independently rejected each oversized field.

| Field | Admin recommendation | AI review editor allows | Server limit | Rejected test value |
| --- | ---: | ---: | ---: | ---: |
| SEO title | 50–70 | 500 | 70 | 71 |
| SEO description | 120–160 | 500 | 170 | 171 |
| Image alt text | No length shown | 500 | 160 | 161 |

**Fix** — Share hard limits across the editor, form and API. Keep recommendations separate, flag invalid fields before leaving the page and call the score “Listing completeness.” A 165-character description can save even though it exceeds the suggested range.

[Scoring](../../ecommerce-admin/src/utils/seoHealth.js#L88) · [Editor limits](../../ecommerce-admin/src/components/products/ProductSuggestionEditor.jsx#L7) · [Submission](../../ecommerce-admin/src/pages/dashboard/products/AddProduct.jsx#L464) · [Server validation](../../ecommerce-backend/backend/validations/productValidation.js#L215)

### 5. The search preview can mislead sellers about indexing and titles

The product preview supplies a placeholder domain and omits the robots and source fields. The shared component consequently displays **noindex, nofollow** and **Unknown** even with Published selected. That display alone says nothing about whether a live listing is indexable. The storefront separately evaluates publication, shop visibility and environment.

| Admin preview | Storefront metadata with a sample shop name |
| --- | --- |
| Blue cotton shirt with button-down collar for everyday wear | Dhaka Home & Decor \| Blue cotton shirt with button-down collar for… |

For the Bangla-only title **নীল সুতির শাড়ি**, the preview ended in `/product-slug` and the saved URL ended in `/product-1798400888870`. The form also accepts 100 characters for a manual slug but creation truncates it to 80.

**Fix** — Reuse the storefront’s branding and truncation logic. Show the actual shop host when known. Mark indexing and final URLs as pending when they cannot be determined. Offer an editable Latin-script slug for Bangla titles.

[Preview screenshot](add-product-evidence/seo-preview.png) · [Preview values](../../ecommerce-admin/src/utils/seoHealth.js#L37) · [Robots display](../../ecommerce-admin/src/components/seo/SeoPreview.jsx#L37) · [Storefront visibility](../../ecommerce-storefront/src/lib/indexability.js#L15) · [Title formatting](../../ecommerce-storefront/src/lib/seo.js#L136) · [Slug creation](../../ecommerce-backend/backend/services/products/productQueryService.js#L7)

## AI reliability and other save issues

| Finding | Reproduced behavior | Recommended change |
| --- | --- | --- |
| **6. Mixed output consumes a full credit** | For “Cup”, the mock provider returned “Ceramic cup” and a blank SEO description. The app supplied “Cup.”, labeled the result AI-generated and recorded one consumed weekly credit. The existing policy releases mixed results. | Track [template-filled fields](../../ecommerce-backend/backend/services/products/productContentAiService.js#L585) and use the existing [mixed-result policy](../../ecommerce-backend/backend/services/ai/aiGenerationPolicyService.js#L83). |
| **7. Web research can match the wrong model** | Web search defaults on. A mock citation for Acme X10 passed the exact-model check for X10+ and entered the writing prompt. The comparison discards the plus sign. | Preserve meaningful suffixes in [model matching](../../ecommerce-backend/backend/services/products/productContentAiService.js#L645). Exclude uncertain matches from the draft. |
| **8. Bangla selection can yield English SEO** | With Bangla selected, Generate all accepted a Bangla description alongside an English SEO title and description. Apply and Save persisted both English fields. | [Check language per requested field](../../ecommerce-backend/backend/services/products/productContentAiService.js#L603), allowing proper names, model codes and units. |
| **9. Valid products can exceed AI upload limits** | A 5.50 MiB PNG uploaded to the draft, but Generate SEO returned HTTP 400. A 12 × 12 variant matrix with zero photos returned `AI_IMAGE_UNSUPPORTED` because the variants field exceeded 16 KiB. | [Optimize photos for every action](../../ecommerce-admin/src/components/products/ProductAiAssistant.jsx#L363), summarize variants and distinguish [file and field errors](../../ecommerce-backend/backend/routes/adminRoutes.js#L316). The form allows 10 MiB per file and the AI endpoint allows 5 MiB. |
| **10. Staff can enter stock they lack permission to save** | A staff account with product access and no inventory management permission entered one unit on a draft. The form returned to the catalog and the API responded HTTP 403. | Explain the [inventory permission](../../ecommerce-backend/backend/controllers/productController.js#L122) beside [stock inputs](../../ecommerce-admin/src/pages/dashboard/products/AddProduct.jsx#L975) and restrict opening quantities to zero for that role. |

## Verification and limits

**220 selected repository tests passed** — 47 admin checks, 123 backend and SEO checks, 48 MongoDB integration tests and 2 Chromium workflows. Three additional browser scenarios exercised AI review, saving, public readback, Bangla, variant pricing, input limits and staff access. The findings above came from those extra checks and targeted helper tests.

The review ran against a clean copy of the named commit with an isolated MongoDB 7 replica and Chromium. The app, form submission, API and database ran locally. AI, web research and media hosting used simulated responses. The storefront comparison used the project’s metadata and rendering functions. No production store, real AI credits or live search results were involved. This report and its two screenshots are the only workspace additions.
