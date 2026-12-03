# Flower CAD — Architecture

The app is an **installable web app** (PWA): it runs in Chrome on Android, installs to the home screen, works offline, and keeps all data on the phone. There is no server database and no hosting bill. A cloud database for syncing between devices can be added later behind `data/` without changing the screens.

## Tools

| Job | Tool | Why |
|---|---|---|
| Language | TypeScript | Catches mistakes in money and quantity math before the app runs |
| Screens | React + Vite | Most common setup, fast to build and test on a PC browser |
| Storage | IndexedDB through Dexie | On-phone database that holds photos as well as records, works offline |
| Design canvas | Konva (react-konva) | Drag, resize, rotate, and layer images with touch |
| Install + offline | vite-plugin-pwa | Makes the site installable and usable without internet |
| Background removal | @imgly/background-removal (on-device) | Photos never leave the phone and there is no per-scan cost. Downloads its 80 MB model once, then works offline. Licensed AGPL: free while this app's code stays public; selling a closed-source version would need a paid licence from IMG.LY or a different library |
| Tests | Vitest | Checks the cost calculations |
| Hosting | GitHub Pages | Free, and gives the HTTPS address the camera and install need |
| Play Store (later) | Capacitor | Wraps the same code as a real Android app |

Needs Node.js and Git installed on the PC. No Android Studio until the Play Store step.

## Publishing

The app is served from https://marielabkt.github.io/flower-cad/. To publish a new version, run `npm run deploy`: it builds the app and pushes the result to the `gh-pages` branch, which GitHub Pages serves. Installed copies pick up the new version by themselves the next time they are opened with internet. Publishing only sends the app's code; inventory data never leaves the device.

## Folder layout

```
flower-cad/
├─ public/              App icons and install manifest
├─ src/
│  ├─ app/              App shell: bottom navigation, routes, theme
│  ├─ domain/           Types and pure calculations (no screens, no database)
│  │  ├─ types.ts
│  │  ├─ costing.ts     Cost per stem/block, arrangement total
│  │  └─ stock.ts       Stock left, usage
│  ├─ data/             Database and nothing else
│  │  ├─ db.ts          Tables and schema versions
│  │  ├─ items.ts       Read/write items and purchases
│  │  ├─ arrangements.ts
│  │  └─ backup.ts      Export / import everything as one file
│  ├─ features/         One folder per screen area
│  │  ├─ inventory/     Item list, add/edit item, record purchase
│  │  ├─ scan/          Camera, background removal, crop
│  │  ├─ designer/      Canvas, piece controls, item picker
│  │  └─ costing/       Cost summary, "I made this"
│  └─ ui/               Shared buttons, forms, dialogs
├─ tests/               Tests for domain/
├─ ARCHITECTURE.md
└─ TASKS.md
```

## Layering rule

```
features  →  data  →  domain
    └──────────────────↗
```

- `domain/` knows nothing about React or the database. All money and stock math lives here so it can be tested on its own.
- `data/` is the only place that touches the database.
- `features/` draw screens and call the other two. Features do not import from each other; shared pieces go in `ui/` or `domain/`.

## Data model

| Record | Fields | Notes |
|---|---|---|
| **Item** | id, kind (flower / receptacle / foam), name, unit (stem / block / each), photoId, cutoutId, details, reusable | `details` holds per-kind extras: colour, dimensions, stems per bunch |
| **Purchase** | id, itemId, date, supplier, packs, unitsPerPack, pricePerPackCents, taxRatePercent, createdAt | Entered the way it is bought: 3 bunches, 10 stems each, $12.00 per bunch, 8.25% tax. Every purchase is kept as history. For a single vase, packs = 1 and unitsPerPack = 1 |
| **Arrangement** | id, name, pieces, thumbnailId, createdAt, updatedAt, madeAt | `madeAt` is empty while it is only a design |
| **Piece** (inside an arrangement) | id, itemId, x, y, scale, rotation, layer, fraction | `fraction` is for part of a foam block (0.5, 0.25) |
| **Usage** | id, arrangementId, itemId, quantity, unitCostCents, date | Written when I press "I made this" |
| **Image** | id, blob | Photos and cut-outs, kept apart so lists load fast |

## Rules that keep the numbers right

1. **Money is stored in whole cents**, never decimals, to avoid rounding errors.
2. **Each purchase works out its own totals**: total paid = packs × price per pack × (1 + tax rate), and units bought = packs × units per pack. Tax is part of what the stem cost me, so it is included.
3. **Cost per unit = total paid ÷ total units bought** across that item's purchases (average cost). Simple, and matches how a mixed bucket of stems is actually used.
4. **The tax rate is saved on each purchase** and the last one used is pre-filled, so a rate change does not alter old purchases.
5. **Stock left = units bought − units used.** It is calculated, never typed in, so it cannot drift.
6. **A design's cost is live** (uses current average cost) until "I made this". At that point the cost per unit is frozen into Usage records, so later price changes do not rewrite what past arrangements cost.
7. **Reusable receptacles** are included or excluded from an arrangement's cost by a per-arrangement switch.
8. **The database schema is versioned** from day one, so app updates never wipe existing data.

## Open decisions

- Average cost (rule 3) or oldest-stock-first costing.
