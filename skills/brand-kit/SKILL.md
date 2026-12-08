---
name: brand-kit
description: Build the brand kit (logo, colours, fonts) of the product a reel-pipeline video is about, before its storyboard is composed. Use when a user starts a video for a product, gives a logo or app icon, or says the video's colours, logo or fonts are wrong.
---

# Brand kit for the product in a video

The video must look like the product's own brand, not like this tool. The kit lives in
`public/brands/<key>/` (`<key>` = the product name in lower case with dashes, e.g. `acme-ledger`):

- `brand.json`: name, logo path, logo aspect, colours (`accent`, `ink`, `background`, `palette`,
  `mono`), fonts (`heading` and `body`, each with the bundled font it renders as), where each value came from.
- `logo.svg` or `logo.png`: a mark with a transparent background (the renderer draws it as a single-colour mask).
- `review.png`: the logo on light and dark, the colours, the fonts. A person checks this.

## Steps

1. **Make it.** Studio projects get one automatically after research. Otherwise:
   - Website: `node scripts/brand/brand-kit.mjs --name "Acme" --url https://acme.example`
   - Studio project: `node scripts/studio.mjs brand <slug>`
   - Mobile app or no website: `node scripts/brand/brand-kit.mjs --name "Acme" --logo icon.png --images out/recordings/*.png`
2. **Look at `review.png`** (open the image; don't guess from the JSON). Check that:
   - the logo is the product's own mark: not a partner logo, not a banner, not a screenshot;
   - the mark survives as a single colour (middle and right panels): a solid block means the background
     was not removed, so ask for an SVG or a transparent PNG;
   - the accent is the colour people associate with the brand, not a link blue or an error red.
3. **Fix with inputs, not by hand.** Re-run with overrides: `--logo <file>`, `--colors "#accent,#ink,#background"`,
   `--font "Heading,Body"`, `--images <screens…>`. Editing `brand.json` directly is fine for one value.
4. **Show the user `review.png`** and say what came from where (the `from` fields). The user confirms
   it is their brand before the storyboard is approved.

## Rules

- Only the product's own site is contacted. No cloud services, no image search, no logo APIs.
- Only make kits for products the user owns or may show. Real products' kits stay out of git:
  `public/brands/` is ignored except the fictional demo (`acme-ledger`) and this project's own brand (`nollaframe`).
- Never put another company's logo in a video, even as a placeholder. No logo found means the video
  shows the name's initial; ask the user for the file.
- A monochrome brand (`"mono": true`, no vivid colour found) keeps the scenes' default accent; set
  `--colors` if the brand has a colour that the site doesn't show.
