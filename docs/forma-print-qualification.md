# FORMA print qualification

Use this procedure before enabling a product, printer or material combination for customer jobs. Repeat it after any template, font, print process, ink, substrate, color profile or raster image processor (RIP) change. A passing digital check does not establish that the physical print matches the proof.

## Prepare a controlled sample

1. Use a local test shop and a blank of the same style, size and material intended for production. Use only original test art. Keep the test order separate from live orders.
2. Configure a 127 × 101.6 mm print surface at 240 dpi. If the process supports a second side, configure it independently and mark its top edge. Record each surface's top and left offsets from fixed physical landmarks on the blank. The on-screen mockup alone cannot establish physical placement.
3. Include the Bengali line **আমার ঢাকা**, a Latin line, a directional arrow, fine strokes, transparent space and artwork near each printable edge. Include an asymmetric mark for detecting a mirror or rotation error. Put a different image on the back. Include a second design on the same SKU to check separation.
4. Review each side in the storefront proof, complete a sandbox order, then change the template revision. Reopen the original order as an authorized merchant. The original revision, SKU, option, quantity, sides and dimensions must still match the approved job.

## Check the files

1. In the merchant order details, locate **Production artwork** for the correct design. Download **production PNG** for each side. Use the small proof and source images only for reference. Keep each order, design and surface in a separate labeled folder on the authorized production workstation.
2. Inspect each PNG in a color-managed application at 100% zoom. The expected file is upright, transparent RGBA with an embedded sRGB profile. Check Bengali conjuncts and vowel marks, Latin text, edge clearance, transparency, orientation, rotation and layer order against the approved proof. Check that each side belongs to the correct design.
3. Confirm the saved millimetres, pixel dimensions and density in the merchant instructions against the file. For either axis, expected pixels equal the nearest whole number to `millimetres × dpi / 25.4`. The 127 × 101.6 mm test at 240 dpi must be 1200 × 960 px. If an application ignores PNG density, enter the saved physical dimensions manually and keep the original pixels.
4. For an optional independent integrity check, compute the SHA-256 hash of each downloaded file. Ask the authorized order administrator to compare it with the corresponding production file's saved `selection.design.files[].sha256`. Match both design and side. In PowerShell, the following command reads only the named file.

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath '.\front-production.png'
```

Stop on any mismatch, missing file, unreadable lettering or unavailable grant. Keep the order on hold and request a new authenticated download or corrected proof. Do not enlarge a checkout thumbnail to substitute for a missing production file.

## Print and sign off

1. Enter the approved dimensions at 100% scale in the RIP. Disable automatic fit, crop and rotation. Apply mirroring exactly once if required by the transfer process. Use the printer's qualified profile for the actual substrate and record the profile name. Confirm white ink, underbase, transparency and edge treatment with the print operator. FORMA supplies an sRGB raster, with no spot-color separations, cutting paths, bleed or automatic CMYK conversion.
2. Agree on dimensional, placement and color tolerances with the merchant **before printing**. Use the actual process and material. Print one controlled sample of every side. For two-sided products, check front/back registration and top-edge orientation on the finished blank.
3. After finishing, measure the printed fiducials and physical offsets with a ruler. Compare colors with the approved physical reference under consistent viewing conditions. Inspect edges, fine strokes and Bengali marks at close range. Check the final item for clipping, unintended backgrounds and accidental reversal.
4. Release only after the operator and merchant record a pass for that combination. If a check fails, document the mismatch, adjust the setup and repeat the controlled sample. Any artwork or placement change requires fresh approval.

| Qualification record | Operator entry |
|---|---|
| Test date, shop, order and design | |
| SKU, variant, template revision, side | |
| Filename and SHA-256 | |
| Expected mm, px and dpi | |
| Printer, RIP version, profile, ink and substrate | |
| Required tolerance and measured size and offsets | |
| Lettering, color, transparency and orientation | |
| Operator and merchant sign-off | |
| Decision and unresolved issues | |

Keep all artwork within approved storage and follow the shop's retention policy for local production copies. Restrict access to the assigned operator.
