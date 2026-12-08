# CCMS brand: "Voice to resolution"

The CCMS mark is a speech bubble (a student's complaint, their voice) with a check mark that starts inside it and breaks out of it (the resolution). The tagline is **Report. Resolve. Improve.**

| File | Use |
| --- | --- |
| `ccms-mark.svg` | The mark alone, on light backgrounds |
| `ccms-logo.svg` | Mark + "CCMS" + tagline, on light backgrounds (README, documents) |
| `ccms-logo-dark.svg` | The same lockup for forest-green or dark backgrounds |
| `../../frontend/public/favicon.svg` | Browser tab icon (mark on a forest tile); `favicon-32.png` and `apple-touch-icon.png` are rendered from it |
| `frontend/src/components/brand/BrandMark.tsx` | The mark and lockup inside the app (inline SVG, no extra request) |

## Colours

| Part | Light background | Dark background |
| --- | --- | --- |
| Bubble | Forest `#1f4d3a` (`--forest-700`) | Limestone `#f1f6f2` (`--forest-50`) |
| Check | Amaltas gold `#c38f22` (`--gold-500`) | Light gold `#e0b45a` (`--gold-400`) |
| "CCMS" | Forest `#163a2c` | White |
| Tagline | Gold `#8c6413` (`--gold-700`) | Light gold `#e0b45a` |

Where the check crosses the bubble edge, a mask cuts a small gap out of the bubble so the mark works on any background.

## Rules

- Keep the Dhirubhai Ambani University logo on sign-in and registration screens; CCMS is a DAU service.
- Leave clear space around the mark of at least one quarter of its width.
- Do not recolour the mark outside the pairs above, stretch it, or add effects other than the soft shadow used on the sign-in photo.
- Minimum size: 16 px (favicon). Below 28 px, use the mark without the "CCMS" text.

## Replacing the artwork

These files were drawn from the approved description. If a final vector file is supplied, replace the three SVGs here and `public/favicon.svg`, re-render the two PNGs, and keep the bubble and check paths in `BrandMark.tsx` in step.
