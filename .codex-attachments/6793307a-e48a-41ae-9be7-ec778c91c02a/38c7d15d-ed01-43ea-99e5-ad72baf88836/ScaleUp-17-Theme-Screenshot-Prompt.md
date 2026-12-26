# ScaleUp • 17 stores, 51 video-ready screenshots

Work inside my existing **Shop for All / ScaleUp** repository as a storefront art director and Playwright engineer. **Execute the whole shoot.** I’m making a frame-by-frame product commercial. Give me 17 distinct, beautifully merchandised demo stores, one per real theme, and three clean 4K PNGs for each store. Deliver the images, a visual index, and a repeatable capture script. I will edit the video myself.

## 1. Find the real themes

Read the repository instructions and inspect the current working tree. Find the theme registry, merchant theme gallery, effective theme resolver, Store Builder, actual storefront routes, cart, checkout, seed tools and local setup. Start the required services. Use the existing framework and package manager.

I expect 17 themes. List their canonical IDs, names, visibility and actual renderers. Verify the resolved theme on each demo tenant after a fresh load. An alias, fallback, color change or unimplemented design brief does not qualify as a separate theme. Distinct official presets may legitimately share a renderer.

Cover every eligible theme, even if the count differs. Keep hidden themes such as Atelier Editorial hidden. If the project provides an authorized internal preview using the actual renderer, keep its captures in a separate private folder and mark their visibility. Report public and private counts separately. If more than 17 are available, include the extras separately and curate the strongest 17 for the main sequence. If fewer exist, deliver everything verified and explain the gap. Never pad the count.

Use a dedicated local test database, isolated demo tenants and disposable browser sessions. Confirm the database and services are local before seeding. Preserve existing source, user changes, permissions, production stores and data. Put new fixtures, scripts and generated assets in a separate capture workspace. Use supported configuration and seed paths. Capture from the local tenant hostnames, using each store’s real routing and cookies. No production writes, public publishing, real notifications, payment attempts, order submissions, commits, pushes or deployments.

## 2. Cast each store for its theme

Preview every installed layout first. Look at image proportions, navigation, typography, content density and the distinctive shopping interaction. Assign the merchandise that best shows those strengths. Give me one sentence explaining each choice in the manifest.

The theme names below come from earlier ScaleUp work. The shop concepts are suggestions for this shoot. **Use only rows that match installed themes.** Adapt any renamed or unlisted theme to its strongest use case. These are candidate pairings, not a claim that every theme shipped.

| Theme if present | Store and featured product | Visual direction |
|---|---|---|
| Luxury Jewellery | ADI Jewellery • antique gold bangles | A single warm macro against deep garnet silk. Keep the engraved edge in focus. Use my approved ADI imagery if available. |
| Minimal Jewellery | Orna • silver drop earrings | Pearl grey, airy margins, one architectural shadow and a close crop showing scale. |
| Modern Fashion | Loom District • indigo overshirt | Sunlit street portrait, crisp denim texture and coordinated separates. |
| Editorial Fashion | Katha • handwoven Jamdani saree | A full silhouette beside a close weave detail, in ivory and vermilion. |
| Modern General | Daypack • commuter backpack | Cobalt accents, a city commute and a carefully arranged everyday carry collection. |
| Minimal General | Still Paper • linen notebook | Top-down stationery, chalk paper and forest green binding. |
| Soft Beauty | Dewline • rosewater gel cream | Frosted glass, pale apricot light and a tactile cream swatch. |
| Modern Electronics | Waveform • noise-cancelling headphones | Graphite surfaces, controlled rim lighting and concise specifications. |
| Fresh Grocery | Bagan • Rajshahi mango box | Orchard greens, ripe fruit, visible weight and clear pack pricing. |
| Express Market | Para Mart • breakfast bundle | Bright pantry packaging, compact categories and fast basket controls. |
| Nordic Living | North Room • oak lounge chair | Daylight, soft linen and an uncluttered warm interior. |
| Brutalist Streetwear | Block 17 • oversized graphic tee | Hard flash, concrete, oversized type and one safety-orange accent. |
| Neon Gaming | Flux • mechanical keyboard | Dark graphite, precise violet edge light and a close-up of the keycaps. |
| Single Product | Halo • portable table lamp | One sculptural object moving from unlit detail to a warm bedside scene. |
| JORA | Rong Pair • coordinated festive look | Pair a teal kurta with an embroidered scarf. Show the real selection tray if supported. |
| PITSTOP | Apex Moto • touring tank bag | Black textile, brushed metal and a compatible bike selected through the real fitment flow. |
| BOXLY | Dear You • tea and chocolate gift box | Overhead packing composition, blush tissue and a finished gift selection. |
| CHAPTER | Folio • illustrated travel hardcover | An original book cover, handsome spine details and a selected print edition. |
| FORMA | Inkfold • custom canvas tote | Original cobalt artwork in the actual print area, carried through to the cart. |
| Atelier Editorial, private only | Maison Mati • hand-thrown stoneware | Sculptural ceramics, directional light and magazine-style negative space. |

## 3. Merchandise before you shoot

- Build each shop through real ScaleUp settings. Give it a distinctive wordmark, coordinated palette, purposeful navigation, a short headline, a precise shopping CTA and a cohesive collection. Preserve the theme’s own type, spacing, component structure and responsive behavior. Respect fixed homepage slots.
- Use sharp, rights-cleared photography. Prefer project assets and my own approved product photos. If image generation is available, use it for original product and lifestyle photography only. Render all interface text, prices and controls through ScaleUp. Keep a record of asset sources. Avoid placeholders, watermarks, repeated banners and fake reviews.
- Seed enough products to fill every visible row, usually 8–12 for a catalog. Respect genuine single-product layouts. Use plausible Bangladeshi taka prices, actual in-stock options, useful descriptions and consistent product imagery. Pick one unmistakable hero product per store.
- Try two hero crops or compositions in proof captures for each store. Choose the stronger one at thumbnail size, then check it at 100%. A viewer should recognize the business and the featured item in one second. Refine weak crops, awkward line breaks and distracting competing elements using the builder.

## 4. Shoot the same three beats in every store

Use Playwright Chromium in a fresh context for each tenant. Capture the actual customer-facing storefront. Use a **1536 × 864 CSS viewport at deviceScaleFactor 2.5**, 100% browser zoom, PNG, device scale and viewport-only screenshots. Verify every master is **3840 × 2160**. Keep dimensions identical across the sequence. Never upscale a smaller capture.

1. **Home** — Start at the top. Show the store identity, strongest hero image or signature shopping feature, and the natural route to the chosen item. Use the featured item in the hero or first visible collection. Make sure the primary subject survives a modest camera push-in.
2. **Product detail** — Navigate through the real store to that item. Select the most attractive available variant or configuration. Show the main image, title, price, key choice and purchase action together where the native layout permits. Use a natural scroll position if needed. Keep the product visually anchored close to its position in the previous shot.
3. **Checkout** — Add that exact selection via the real cart or buy-now flow. Reach the populated checkout, choose a valid local delivery option and cash on delivery if supported. Use synthetic test details only where required. Show the item, quantity, variant, subtotal, delivery charge and total. Expand a collapsed summary through its own control. Verify the math. Stop before submission. Preserve a shared checkout layout if ScaleUp uses one. If the summary and payment controls cannot fit together, prioritize the summary and save a second detail view in extras.

Use ordinary storefront controls to dismiss popups. Let lazy images load, return to the intended scroll position, wait for fonts and visible image decoding, settle the carousel at a deliberate slide and confirm stable layout across consecutive frames. Hide the caret and move the cursor away. Use the supported local production build to avoid development badges. No pasted UI, CSS redesigns, invented controls, browser chrome, cursors, captions, frames, perspective effects or baked-in shadows around the screenshot. I’ll add 3D movement in editing.

## 5. Review, refine and deliver

Make a contact sheet with one labeled row per store and three columns in the same order. Review the rows together for variety and visual continuity. Then inspect **every master at full resolution**. Check resolved theme IDs, missing media, duplicate images, broken fonts, clipped text, overlays, wrong tenants, default content, selected options and totals. When a theme uses a drawer or a dedicated configurator instead of a product page, capture its real equivalent and record that distinction. Compare the strongest stores against the weakest. Improve the weakest three, recapture all affected frames and rebuild the sheet. Report unresolved issues honestly.

Deliver a ZIP named `ScaleUp-Theme-Capture.zip` containing these items.

- `masters/01-theme-slug/01-home.png`, `02-product.png`, `03-checkout.png` and equivalent numbered folders for the full set. Target 51 verified masters. Keep proofs and extras out of this count.
- `contact-sheet.jpg` with readable theme and store names outside the images.
- `manifest.csv` with sequence number, theme ID, visibility, brand, pairing rationale, hero product, variant, price, checkout total, filenames, dimensions and QA result.
- `capture/` with reusable scripts, fixture definitions, asset credits and exact local rerun instructions. Exclude credentials, customer information, database dumps and dependencies.
- `edit-order.md` naming the best opening shot, three strongest complete shopping journeys and a recommended sequence of all stores. Alternate close-ups with wide scenes and warm palettes with cooler ones. Make the strongest visual the opener.

Keep any private proofs outside the public-ready ZIP. Include an optional mobile capture command using a real **432 × 768 CSS viewport at 2.5×** for **1080 × 1920** Reels assets. Never crop a desktop screenshot to imitate mobile.

Run the scripts, inspect the outputs, fix failures, and verify the ZIP opens. Finish with the absolute paths to the ZIP and contact sheet, the verified counts by page type and the strongest theme choice with a visual reason. A plan, seed script or screenshot generator alone is incomplete.
