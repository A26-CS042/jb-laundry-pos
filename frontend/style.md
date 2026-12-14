# style.md — JB Laundry "Mockup Ujicoba" direction

Source of truth: Figma file `404W6fXQy0CWNqetGNafRF`.

- **Benchmark:** page `Mockup 3` (`441:2`), measured from frames `Desktop - 10` (`452:121`, photo hero) and `Desktop - 8` (`447:8`, light hero with halo and bubbles).
- **Screens to elevate:** page `Mockup 2 - Experimental` (`288:785`). Its screens are already implemented on `origin/development` (`frontend/src/pages/*`).

Every value below is tagged:

- **M**: measured from Figma MCP (`get_design_context` / image fill pixels). The source node id is given.
- **D**: derived. Mockup 3 has no such value, so it is chosen to extend the benchmark, with the reason.

## 0. What Mockup 3 contains (and what it does not)

| Item | Finding |
| --- | --- |
| Designed screens | Landing hero only: 4 iterations (`441:5`, `447:8`, `451:78`, `452:121`). |
| Empty slots | `Form Pickup` (`441:8`), `Nota Digital` (`441:10`), `Login Page` (`441:12`), `Antrean Pick-Up` (`441:15`), `Daftar Pesanan` (`441:17`) and `Dashboard / Rekap Kas` (`441:19`) are blank 1440×1024 frames. |
| Variables / styles | None (`get_variable_defs` on `452:121` returns `{}`). |
| Prototype interactions | 0 (`get_interaction_context` on `441:2`). |
| Motion layers | 0 (no `hasMotion="true"` in page metadata). **No motion can be extracted.** Motion tokens in §6 come from `CLAUDE.md` §4 plus `better-motion`. |
| Business notes | Text node `442:1688`: service-zone dropdown, automatic Pelanggan Lama/Baru badge, WA confirmation after submit, max 1–2 active pick-ups per WA number plus IP rate limit, and a cancel reason of "Fiktif/Tidak Merespons". |

## 1. Color

| Token | Value | Tag | Source / reason |
| --- | --- | --- | --- |
| `canvas` | `#F0F4F9` | M | Frame fill `452:121`, `447:8`. Pixel-verified (432,000 of 432,000 px in the lower band). |
| `surface` | `#FFFFFF` | M | Search pill fill `452:129`. |
| `brand-600` | `#2364B4` | M | Pixel mode of the brand image fill (`446:3`, `452:142` logo). White text on it: 5.9:1. On `canvas` as text: 5.4:1. |
| `brand-ink` | `#06152A` | M | Darkest pixel mode of the same logo raster (wordmark navy). |
| `ink` | `#06152A` | D | Mockup 3 text is `#000000` (`447:9`, `451:72`). It uses the logo navy instead so text belongs to the brand. Contrast is about 17:1 on canvas. |
| `ink-2` (secondary) | `#3D4859` | D | Navy at 78% over white. 9.6:1 on white. |
| `ink-3` (muted, placeholder) | `#656E7B` | D | Navy at 62% over white. 5.2:1 on white and 4.7:1 on canvas. Mockup 3's placeholder `rgba(0,0,0,.5)` (`452:134`) is only 3.9:1 on white and fails AA (see §8). |
| `hairline` | `rgba(0,0,0,.05)` | M | Stroke `452:129` (1px) and `447:12` (0.864px). For surface outlines only. |
| `divider` | `rgba(6,21,42,.08)` | D | Rule inside a white surface. The hairline is invisible on white. |
| `field-border` | `#8A929E` | D | Input and checkbox boundary. 3.1:1 on white (WCAG 1.4.11). |
| `brand-50` / `100` / `200` | `#F2F6FA` / `#E0E9F4` / `#C1D4EA` | D | `brand-600` mixed into white at 6 / 14 / 28%. Note: `canvas` is about a 7% brand tint, so the scale is consistent with M. |
| `brand-700` / `800` | `#1C5092` / `#143C6F` | D | `brand-600` mixed toward `brand-ink` at 25 / 50%. Used for hover and pressed fills. |
| `halo` | `#3FBCF6` at 6%, Gaussian σ 64.9px, ellipse 694×216 | M | `451:77` (Ellipse 19). |
| `bubble` | linear `#EDEDED` → `#CCCCCC` (50%), fill-opacity 0.58 | M | `449:51`–`449:56`, `451:57`–`451:70`. |
| Status text | `success #067647` · `warning #9A5B00` · `danger #B42318` · `info = brand-600` | D | Domain need (paid/unpaid/cancelled). Each is at least 5.4:1 on white. Shown as a dot plus text, never as a pastel pill. |

## 2. Typography

Family: **Manrope** (M, every text node in `441:2`). It replaces Inter app-wide. Numbers use `font-variant-numeric: tabular-nums`.

| Role | Size / line-height / weight | Tag | Source |
| --- | --- | --- | --- |
| Display (photo hero) | 42 / 1.1 / 800 | M | `452:123` |
| Title (light hero) | 32 / normal / 500 | M | `447:9` |
| Body, nav, subtitle | 14 / normal (≈19px) / 500 | M | `451:72`–`75`, `452:128` |
| Chip label | 9.889 / 500 | M | `447:12`. **Rejected:** below the 12px floor. Use the 12/16 caption role instead. |
| Page title (app screens) | 24 / 1.2 / 700 | D | Between title 32 and body 14 for dense operational screens. |
| Section title | 16 / 1.35 / 700 | D | |
| Body (app) | 15 / 1.5 / 500 | D | Keeps the 15px body Mockup 2 validated for cashier legibility. |
| Caption | 12 / 1.35 / 600 | D | Smallest allowed size. |
| Money, large | 28–34 / 1.1 / 800, tabular | D | Total payable, KPI. Same weight as Display (M 800). |

Hero text on the photo takes `text-shadow: 0 4px 22.1px rgba(0,0,0,.25)` (M, `452:123`, `452:128`).

## 3. Space, size and layout

| Token | Value | Tag | Source |
| --- | --- | --- | --- |
| Page container | 1148px, centered (146px inset at 1440) | M | Logo `x=146` (`452:142`), nav right edge `x=1294` (`451:75`). |
| Header band | 81px (logo 157×35 at `y=23`) | M | `452:142` |
| Nav gap | 24px | D | Mockup 3 measures 23 / 26 / 21px (`451:72`–`75`), so it is normalized. |
| Search pill | 407×46, icon box 20 at 16px inset, icon→text 13px | M | `452:129`, `452:130`, `452:134` |
| Chip | 34px tall, padding 8.6 / 11.2 / 8.6 / 14.7, gap 6.9 | M | `447:12`. Normalized to 34px tall, 12/14px x-padding, 6px gap. |
| Hero rhythm | Title→sub 15px, sub→search 43px (photo). 10 / 40px (light). | M | `452:121`, `447:8`. Use 16 / 40. |
| Base unit | 4px (Tailwind scale) | D | |
| Control height | 44px (sm 36, lg 52) | D | Tap target ≥ 44px. Mockup 3's 46px pill rounds to 44 + 2px border-box. |
| App shell | sidebar 248px, mobile top bar 56px, bottom nav 64px + safe area | D | |

## 4. Shape and elevation

| Token | Value | Tag | Source |
| --- | --- | --- | --- |
| `radius-pill` | 9999px | M | Search pill 47px on 46px height (`452:129`), chip 62.2px on 34px (`447:12`). |
| `radius-surface` | 20px | D | Mockup 3 has no card. A large soft radius matches the pill language. |
| `radius-inset` | 12px | D | Concentric: 20px outer − 8px padding. |
| `shadow-float` | `0 2px 27px rgba(0,0,0,.05)` | M | `452:129` |
| `shadow-raised` | `0 10px 30px rgba(6,21,42,.08)` | D | Hover state for KPI/menu cards (CLAUDE.md §4 #2). |
| `shadow-overlay` | `0 24px 60px rgba(6,21,42,.16)` | D | Drawer and dialog. |
| Hero photo | blur 4.15px + overlay gradients | M | `452:122` |

## 5. Assets (from Mockup 3)

| Asset | Node | Use |
| --- | --- | --- |
| Logo wordmark (JB LAUNDRY · JAVA BROTHERS) | `452:142` image fill, crop box (121,108)–(1476,406) of the 1600×900 brand sheet | `src/assets/brand/jb-wordmark.png` |
| Hero photo (laundry room) | `452:122` | `src/assets/brand/hero-laundry-room.jpg` |
| Mascot (washing-machine face) | `448:23` (sprite `369f6ca61b9e1139.png`) | "Tanya CS" chip icon |
| Search glyph | `452:131` (SVG, stroke 1.2495, 50% black) | Replaced by lucide `Search` at the same 20px box (same silhouette). |

## 6. Motion (Mockup 3 has none; from CLAUDE.md §4 + better-motion)

| Token | Value | Rule |
| --- | --- | --- |
| Press | `scale .98`, 150ms ease-out, `enabled:active:` only | CLAUDE.md §4 #1. The project-wide convention wins over better-motion's 0.96. |
| Hover lift (KPI/menu cards only) | `translateY(-2px)` + `shadow-raised`, 200ms ease-out, `(hover:hover) and (pointer:fine)` | CLAUDE.md §4 #2 |
| Skeleton shimmer | 1.4s linear loop on `transform` of a pseudo-element; static under reduced motion | CLAUDE.md §4 #3. Never "Loading…" text alone. |
| Color / opacity | 150ms ease-out, never a spring | better-motion |
| Spring (small swap) | `{ type: "spring", duration: 0.3, bounce: 0 }` | better-motion |
| Spring (tab/nav indicator) | `duration: 0.4, bounce: 0`, one `layoutId` per indicator group | better-motion |
| Spring (drawer) | `duration: 0.45, bounce: 0` | better-motion |
| Enter (infrequent) | opacity 0→1, blur 4px→0, y 12→0, 300ms ease-out, stagger 100ms (hero only) | better-motion |
| Exit | opacity →0, blur 4px, y −12px, 150ms ease-out | better-motion |
| Dropdown | 250ms enter / 150ms exit, scale from 0.97, origin at trigger | better-motion |
| Dialog / drawer | 350–450ms enter from scale 0.98 (dialog) or translateX (drawer), exit 150–200ms | better-motion |
| Easing | `ease-out` = `cubic-bezier(0.2, 0, 0, 1)`; loops are `linear` | better-motion |
| Reduced motion | `<MotionConfig reducedMotion="user">` + CSS `prefers-reduced-motion` guard; blur branches on `useReducedMotion()` | better-motion / better-accessibility |
| Properties | `transform`, `opacity`, `filter`, `clip-path` only. **Never `transition-all`.** | better-motion |

## 7. Banned AI-slop list (Mockup 2 → Mockup Ujicoba)

| # | Banned pattern | Where Mockup 2 / current code does it | Replacement |
| --- | --- | --- | --- |
| 1 | Inter as the default "neutral" face | DS v2 `288:787`; `tailwind.config.js` `fontFamily.sans` | Manrope (M) |
| 2 | Generic SaaS gradient banners | old `App.tsx` `from-sky-600 to-indigo-700` | Flat `canvas` + the photo hero |
| 3 | Uniform card grids (N identical tiles, icon in the corner) | 4 KPI tiles (`288:2922`), 3 step cards (`334:3047`), 3 churn cards | One surface split by dividers, or a ranked list with a lead item |
| 4 | Card soup: every section in the same bordered white box | Kasir `288:1276` (7 boxes), Pickup form `310:926` | Sections separated by space and titles. Surfaces only where content is a unit. |
| 5 | Pastel pill confetti and stacked double badges | Orders `288:2206` (status pill + payment pill per row) | Status dot + text. Payment as plain text, with "Belum lunas" in `warning`. |
| 6 | Status-dot eyebrow pill above the hero | "● Layanan Antar-Jemput & Outlet Aktif" (`334:3047`) | Removed. The headline carries the message. |
| 7 | Meaningless ALL-CAPS / letter-spaced eyebrows | old `App.tsx` `uppercase tracking-wider` labels | Sentence-case labels |
| 8 | Icon-in-tinted-square before every title, emoji as icons | Step cards, tariff card, pickup steps | Icons only where they aid scanning, inline at text size |
| 9 | `transition-all` | 12 occurrences in `src/pages/*`, plus `button.tsx` and `input.tsx` | Named properties |
| 10 | Bounce springs, `animate-bounce`, decorative `animate-pulse` dots | "Backend Gateway Aktif" pulse dot, `AuthCheckingScreen` pulse logo | `bounce: 0`. Status shown by a static dot. |
| 11 | "Loading…" / "Memproses…" text as the only loading state | `AuthCheckingScreen`, parser button "Memproses..." | Skeleton shimmer (CLAUDE.md §4 #3) plus an `aria-live` status |
| 12 | Hard-coded tariffs in UI copy | `utils/pickupAi.ts` L147–150; `CustomerHomePage` fallback `45000` | Read from `fetchTariffCatalog()`; show "Tarif sedang dimuat" when absent |
| 13 | Real-looking personal data in mocks | "Budi Santoso", "Jl. Raya Duren Sawit No. 21", "Wisma Sani Kamar 214" | `Pelanggan Demo N`, `0812-0000-000N`, `Alamat Demo N` (CLAUDE.md §2) |
| 14 | Equal-weight action triplets on every row | Orders: Ubah Status / Kirim WA / Lihat Nota × 8 rows | One primary row action + an overflow menu |
| 15 | A full-width primary button on every card | Antrean: "Konfirmasi & Timbang" × 4 (`288:4608`) | One primary per view. The row action is secondary until the row is selected. |
| 16 | Decorative fake-precision analytics copy | "+8,4% vs 1–24 Okt" when no comparison was computed | Show a delta only when computed. Otherwise omit it. |
| 17 | Sub-12px text, uneven gaps | Mockup 3 chip 9.889px, nav gaps 21/23/26px | 12px floor; 24px nav gap |
| 18 | Placeholder ellipsis copy | Mockup 3 "Tanya ...." | "Tanya CS" |
| 19 | Glassmorphism / backdrop-blur chips | old `App.tsx` `bg-white/20 backdrop-blur-sm` | Solid surfaces |
| 20 | A floating chat pill competing with the primary CTA | "● Asisten JB Laundry" pill (`334:3047`) | The chat entry lives in the tracker pill ("Tanya CS"), as in Mockup 3 |

## 8. Known conflicts (reported, not silently changed)

| Conflict | Owner | Decision |
| --- | --- | --- |
| Mockup 3 photo hero: white text measured at about 2.1:1 (H1) and 2.3:1 (subtitle) median on `452:121` | better-accessibility / better-colors | Keeps the photo and white type. Adds a navy radial scrim (`rgba(6,21,42,.58)`, D) and a 1px text halo. Measured in the build, under the glyphs: H1 7.5:1 median and 3.5:1 at p99; subtitle 7.0:1 median and 4.7:1 at p99. |
| Mockup 3 placeholder `rgba(0,0,0,.5)` is 3.9:1 on white | better-accessibility / better-colors | Uses `ink-3` (5.2:1) |
| Mockup 3 pill boundary (white on `#F0F4F9`, 5% stroke) is below 3:1 for UI components | better-accessibility | Kept for the landing search pill (it is identified by its icon and placeholder). Form inputs use `field-border`. |
| CLAUDE.md press scale 0.98 vs better-motion 0.96 | better-motion | 0.98, the project-wide convention |
| Tariff Cuci+Setrika Lengkap Rp10.000 vs Setrika/Parsial Rp7.000 still awaiting the owner | CLAUDE.md §2 | Not decided in UI. Values come from `/services`. |
