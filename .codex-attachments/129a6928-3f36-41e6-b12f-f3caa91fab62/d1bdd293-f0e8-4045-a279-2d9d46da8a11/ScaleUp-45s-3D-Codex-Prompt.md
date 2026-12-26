# ScaleUp • The detail that catches your eye

## Production prompt for Codex

Direct, build, render and inspect a **45-second 3D commercial for ScaleUp**. Work inside my existing Shop for All / ScaleUp workspace. Use the real storefront screenshots and official branding. Make separate English and Bangla editions for merchants in Bangladesh. Deliver an editable project and four finished films. Continue through rendering, playback, critique, repairs and final verification.

**The idea** is to start so close to a bangle that we see its craftsmanship before we see the shop. As the camera pulls back, the viewer discovers that the photograph lives inside a ScaleUp storefront. Sixteen other shops open around it. When a shopper notices the same bangle, we follow it all the way to checkout. The final question turns the story back to the merchant. *What will catch their eye in your store?*

## 1. Establish the assets and the limits of the story

1. Read the repository instructions. Create a separate `commercial/scaleup-45s/` workspace for this production. Preserve all app code, existing user edits, data and original media. No production mutations, deployment, payment, real order or contact with customers.
2. Locate `ScaleUp-Theme-Capture.zip` or its extracted folder. Read `manifest.csv`, `edit-order.md` and `contact-sheet.jpg`, then open the individual masters. Expect `masters/NN-theme-slug/{01-home,02-product,03-checkout}.png` at 3840 × 2160. Accept equivalent verified names. Locate the official ScaleUp SVG, wordmark and brand fonts in the app or supplied assets. Keep the store’s own logo inside its captured UI.
3. Match every home, product and checkout using theme ID, store, item, chosen option and price. Check totals against delivery and discounts. Exclude hidden themes, private proofs, fallbacks, duplicates, broken files and personal data. A shared checkout design is fine when the cart contents are correct. Log the verified public count before recording the narration.
4. If images are missing, use the existing capture scripts or the companion screenshot brief to recapture in isolated local demo tenants with Playwright. If only the app is available, capture actual public themes through the local storefront, choosing one featured item per tenant and following it through a populated checkout. Stop before submitting. If there is no access to either source, build the timing and scene rig, report the exact missing media and label any proof as incomplete. Never invent a storefront, logo or proof of purchase.
5. Assign **A** to ADI Jewellery’s bangle if the three screens match and the opening photo is sharp. Otherwise select the strongest verified trio and rewrite the object references in both languages before recording. Assign **B–Q** to the other 16 shops in four groups of four. Use a different silhouette and palette for each group. Place a single-product layout and a rich catalog under their corresponding lines. Derive the choices from the contact sheet.
6. If fewer public sets remain after recapture, adapt the formation, remove the number from the copy and report the shortfall. Never present a private theme as available. If more exist, curate 17 as examples and use the unnumbered voice and type alternative. Create a shot manifest linking each visible screenshot to its source, scene, frame range, position and format.

## 2. Build a physical set

Imagine a quiet product photography studio. Seventeen thin display panels sit on a circular track over satin charcoal. Their edges catch a narrow line of warm light. A teal reflection taken from the official mark travels along the track only when a page changes. The stores supply almost all the colour.

Use **Remotion, React, TypeScript, Three.js with React Three Fiber and @remotion/three, Playwright and FFmpeg**. Use the repository’s package manager. Keep copy, shot timing, store assignments, crop coordinates and camera poses in editable data files. If the companion timing CSVs are present, import them as the starting edit. Their out frames are exclusive. Use one shared scene graph with independent English and Bangla cue tracks. Drive the scene deterministically from the Remotion frame. Use real geometry, perspective, light falloff, contact shadows, occlusion and parallax. Do not use a stack of CSS-transformed stills as the 3D scene. A browser-compatible Three.js renderer or an equivalent offline 3D pass composited in Remotion is acceptable.

- Model each panel with a subtle bevel, a graphite back and a recessed image surface. Pivot the page like a rigid display leaf around a vertical pin. A second surface comes forward behind it. During a turn, a narrow glint on the edge tells the viewer where to look. Keep the screenshot flat and correctly proportioned. No stretched corners, mirrored text or flexible paper warps.
- Map the PNGs in sRGB. Preserve the storefront’s whites and brand colours with an unlit screen material. Keep cinematic lighting on the frame and set. Use mipmaps and anisotropic filtering for moving angles. Load only the current and next groups at full quality. Use smaller derivatives for distant panels. Wait for textures, fonts and shaders to be ready before capture.
- Use a 45–65 mm full-frame equivalent lens as a starting point. Move the camera through space. Ease in and out with continuous velocity. Let foreground edges motivate transitions. Keep the reading surface close to straight on and still during important holds. Limit motion blur to fast travel. Keep focus on the product or purchase action. No constant floating, glowing grids, spinning logo templates or generic particles.
- For the hero, mark the product, price, CTA, thumbnail and total in normalized screenshot coordinates. Use these points for camera targets and cursor paths. A product photo may lift a few millimetres as a separate texture cut from its exact bounds. Mask the original cleanly and return it to the same frame. If a separation exposes missing pixels, keep the screen intact.
- Use one restrained cursor on desktop. Follow a curved path, decelerate, press, release and let the next real state appear. Only click a control that genuinely leads there. If an intermediate cart step is missing, recapture it or cut on the product image. In vertical use a subtle touch response only on genuine mobile UI.

## 3. Lock the edit to 1,350 frames

Use 30 fps constant frame rate. Frame intervals below include the first frame and exclude the last. Frame 1349 is the last displayed frame. No extra intro, slate or black tail.

| Time | Frames | Picture and sound |
|---|---|---|
| 0–5 s | 0–150 | **The reveal.** Open on visible gold detail, already in focus. A faint metallic tick. At “step back”, dolly out to discover the photo inside A’s homepage. Use the original high-resolution photo for the macro if needed, matching the crop exactly. Land on a clear store identity by 4 s. |
| 5–15 s | 150–450 | **Choice.** Pull sideways along the arc. Four successive groups B–E, F–I, J–M and N–Q get 75 frames each. Within each group one homepage faces the lens, three distinct neighbouring shops remain visible in depth. Settle the lead for about 40 frames. Carry the direction of travel across cuts. Place the approved number on screen once, only if verified. |
| 15–21 s | 450–630 | **Recognition.** The last panel edge wipes into the same bangle on A’s home. A gentle click carries its image into the real product page. Settle on the design, then the name and price. Give the product page at least 60 steady frames. Show a selected option only if captured. |
| 21–26 s | 630–780 | **The checkout.** Track the bangle into the matching thumbnail. Reveal the order summary, delivery and total. Keep the key figures readable for at least 60 steady frames. End the interaction here. No purchase confirmation or invented notification. |
| 26–38 s | 780–1140 | **Two ways to shop.** Revisit the four groups in consistent order, 90 frames each. Bring a different shop from each group to the front. Start with the four product surfaces, turn the display leaves together and land on their four respective checkouts. Use roughly 34 frames for products, 18 for the turn, 38 for summaries. Show one decisive detail at a time. The other three establish variety. |
| 38–41 s | 1140–1230 | **The answer.** Over a deliberate pause in the voice, pull up to see the 17 homepages on the arc. The curve echoes the bangle. Track along the illuminated rim as it passes the lens, revealing the official ScaleUp mark behind it. One soft resolving sound. |
| 41–45 s | 1230–1350 | **The signature.** Let the real mark settle on “ScaleUp”. Reveal the wordmark, local tagline and clean URL in sequence. Finish all movement by frame 1275. Hold the final 75 frames. No fade to black. |

**Direct the four return passes differently.** On B–E, follow the quickest path from the hero image to the checkout thumbnail. On F–I, match the silhouette of a second product across the turning edge. On J–M, start wider and let one coloured product emerge between its neighbours. On N–Q, decelerate into a near-still front view before the final pullback. The camera should feel as though it travels around one connected set. If the four turns start to feel mechanical, hide one behind a foreground frame and cut on matching product position instead.

All 51 verified pages should appear in **each** edit. Treat the group shots as a demonstration of range. Only the lead needs readable fine print, but every supporting store must expose identifiable content. Do not count back-facing, obscured, unloaded or offscreen pages. In the nominal plan A contributes three pages and four groups contribute twelve pages each. Prove coverage with labeled proof frames and a shot manifest.

## 4. Direct two native readings

Create **two separate narration masters**. Use matching supplied 45-second recordings unchanged if present and align the edit to their actual cadence. If their words differ, adapt the footage to what the recordings actually say and preserve this 45-second structure. For any language without a matching supplied voiceover, record the script below with an available authorized voice tool, using separate native performances. Do not reuse, stretch, regenerate or splice the previous 37-second mixes. Never clone a person’s voice. If speech generation is unavailable, deliver clearly named picture proofs and recording scripts, identify the missing voice asset and continue every independent task.

Choose a warm, assured, conversational voice in each language. Bangla should sound like an experienced Bangladeshi merchant speaking naturally to another merchant. English should be clear, relaxed and direct. Pronounce ScaleUp as “Scale Up” or “স্কেলআপ”. Prepare each language as its own continuous read. Record two reads when practical and choose the more natural one. No announcer shout. Do not read timestamps or headings.

| Cue | Target seconds | English | বাংলা |
|---|---|---|---|
| 01 | 00.40–02.63 | See the detail on this bangle? | চুড়ির নকশাটা দেখছেন? |
| 02 | 02.80–04.87 | Now, take a step back. | এবার একটু দূর থেকে দেখুন। |
| 03 | 05.20–09.23 | With ScaleUp, choose from seventeen storefront themes. | স্কেলআপে আছে সতেরোটা থিম। বেছে নিন আপনারটা। |
| 04 | 09.50–14.57 | Give one piece the spotlight. Or show the whole collection. | একটা পণ্য আলাদা করে দেখান। কিংবা সাজিয়ে রাখুন পুরো কালেকশন। |
| 05 | 15.27–17.87 | That bangle caught someone’s eye. | সেই চুড়িটা একজনের নজর কেড়েছে। |
| 06 | 18.07–20.80 | They look closer and check the price. | নকশা দেখলেন, দামটাও জেনে নিলেন। |
| 07 | 21.33–25.47 | At checkout, they see the total, including delivery. | চেকআউটে দেখলেন, ডেলিভারিসহ মোট কত পড়বে। |
| 08 | 26.43–29.83 | Some shoppers know exactly what they want. | কেউ জানেন ঠিক কী কিনবেন। |
| 09 | 30.27–33.57 | Others find it while they browse. | কেউ আবার দেখতে দেখতেই পছন্দ করে ফেলেন। |
| 10 | 34.23–37.90 | What will catch their eye in your store? | আপনার দোকানে কোনটা তাঁদের নজর কাড়বে? |
| 11 | 41.00–44.33 | ScaleUp. Your store. Your way. | স্কেলআপ। আপনার দোকান, আপনার মতো। |

**Before recording**, apply these checks.

- Only use “seventeen” when seventeen distinct public themes are confirmed. Otherwise use “With ScaleUp, choose a theme that feels like your store.” / “স্কেলআপে আপনার দোকানের সঙ্গে মানানসই থিম বেছে নিন।” Omit the numerical gallery line in that case.
- If delivery is absent or pending, use “At checkout, they can review the order and the total.” / “চেকআউটে অর্ডার আর মোট দামটা দেখে নিলেন।” If a product, price or collection is missing, adapt the narration to what can be seen.
- These are performance windows. Measure the recorded words, place markers on the actual waveform and retime action inside each shot separately for each language. Aim for the bangle return, price, total and brand to land within three frames of their spoken cues. Adjust pauses or rerecord a new take before speeding up a voice. Leave the closing breath intact.

## 5. Finish the sound and typography

Use an original, minimal instrumental bed if available, with soft plucked tones, restrained low end and breathing room. A 120 BPM pulse felt in half-time aligns with 15-frame beats. Keep the first second almost bare so the metallic tick can introduce the product. Never use audio ripped from a reference video. Introduce a delicate metal tick, a soft pivot sound and a quiet click only where physical motion motivates them. Use approved or original sound. Keep narration forward, duck the bed under phrases and let it surface in the 38–41 s pause. Target roughly −14 LUFS integrated per final mix and ≤ −1 dBTP. Check on headphones and a phone speaker if available. Save separate 48 kHz narration, music and effects stems.

Keep the real UI language unchanged. Localize only narration, added type and subtitles. Use the official ScaleUp typeface where available and a locally loaded Bangla font such as Noto Sans Bengali with correct shaping. No letter spacing on Bangla text. Check the conjuncts in “স্কেলআপ” and “পছন্দ”. Produce accurate UTF-8 SRTs from recorded speech. Keep the four main exports free of burned-in subtitles.

| Element | English | Bangla |
|---|---|---|
| Optional gallery line | 17 storefront themes | ১৭টি থিম |
| Final tagline | Your store. Your way. | আপনার দোকান, আপনার মতো। |
| Final URL | scaleup.codes | scaleup.codes |

## 6. Compose each format separately

**Landscape, 1920 × 1080.** Use the width for lateral travel, with one lead panel and three offset neighbours arranged along a shallow arc. Let the hero fill the frame during product and checkout holds.

**Facebook Reels, 1080 × 1920.** Use a dedicated portrait camera. Arrange the supporting panels above and below the central lead like a vertical shop window. Prefer the companion native mobile captures or recapture through the same storefront at 432 × 768 CSS pixels, 2.5× device scale. If only desktop masters exist, present them as framed desktop displays with deliberate detail inserts. Never stretch a desktop screenshot into a phone. Keep the product, prices, brand and URL away from social overlays. Use conservative working margins of 10% left, 15% right, 14% top and 22% bottom for critical copy. Review at 360 × 640 display size.

## 7. Judge the first edit and make a better second edit

Render low-resolution previews of both aspect ratios with both voices. Watch them muted first, then at normal speed with sound. Write down the weakest three moments with timecodes, change them and compare before and after. Score the revised work out of 100 using 25 for accurate, readable UI, 20 for storytelling, 20 for physical camera movement and lighting, 15 for native voice and synchronization, 10 for portrait composition and 10 for brand finish. Below 90, revise the weakest area and review again. A score cannot excuse missing footage, broken Bangla, wrong totals or an unverified file.

Render all four final films locally with Remotion and FFmpeg. Use high-quality H.264 High Profile, CRF 15–17, yuv420p, BT.709 with correct conversion, square pixels, AAC stereo 48 kHz at 256 kb/s and fast-start MP4. Keep each timeline exactly 45.000 seconds. Use the full 1,350 frames and an audio master of 2,160,000 samples per channel at 48 kHz.

For every encoded file, run FFprobe to verify dimensions, duration, decoded frame count, frame rate and audio. Decode it end to end with FFmpeg to catch errors. Actually inspect each export, including the first frame, every transition, hero price, checkout total, logo hold and final frame. Check for texture flicker, clipped words, missing glyphs, sync drift and unreadable small text. Correct defects and rerender affected outputs. Distinguish automated checks from any playback or listening checks you could not perform.

## 8. Deliver the finished work

- `ScaleUp-45s-EN-Landscape.mp4` and `ScaleUp-45s-BN-Landscape.mp4`
- `ScaleUp-45s-EN-Reels.mp4` and `ScaleUp-45s-BN-Reels.mp4`
- Separate English and Bangla narration WAVs, audio stems, localized SRTs and final script text.
- `ScaleUp-45s-Project.zip` with editable source, lockfile, permitted local media, scene and camera settings, cue markers, screenshot mapping, setup instructions and exact commands for previews and individual or batch renders. Exclude secrets, dependencies, caches and private captures.
- A short QA report with the verified screenshot count, per-export media checks, proof sheets, improvements made after the first cut and honest limitations. Test that the archive opens.

Finish with the actual output paths and render status. Do not stop after writing code, making a storyboard or producing one sample.
