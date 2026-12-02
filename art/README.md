# Return Belt — Art Direction & Studio Rebuild Spec

Static style frames locking Return Belt's visual target for Meta Horizon Studio. Open [style-frames.html](style-frames.html) directly to inspect the full board, or pass `?frame=<id>` (`gameplay`, `shop`, `shift-end`, `title`, `cover-landscape`, `cover-square`) to isolate a single frame flush at native pixels.

---

## 1. Exported Frames

| Frame | Source ID | 1x Export | 3x Phone Export (`1170×2532`) |
|---|---|---|---|
| Gameplay (Decision Moment) | `gameplay` | [frames/01-gameplay.png](frames/01-gameplay.png) (`390×844`) | [frames/3x/01-gameplay.png](frames/3x/01-gameplay.png) |
| Shop (After Shift 2) | `shop` | [frames/02-shop.png](frames/02-shop.png) (`390×844`) | [frames/3x/02-shop.png](frames/3x/02-shop.png) |
| Shift End (6/8, Par 7, 2★) | `shift-end` | [frames/03-shift-end.png](frames/03-shift-end.png) (`390×844`) | [frames/3x/03-shift-end.png](frames/3x/03-shift-end.png) |
| Title Screen | `title` | [frames/04-title.png](frames/04-title.png) (`390×844`) | [frames/3x/04-title.png](frames/3x/04-title.png) |
| Cover — Landscape (16:9) | `cover-landscape` | [frames/05-cover-landscape.png](frames/05-cover-landscape.png) (`1280×720`) | — |
| Cover — Square (1:1) | `cover-square` | [frames/05-cover-square.png](frames/05-cover-square.png) (`1024×1024`) | — |

---

## 2. Color Palette & Contrast Rules

### Core 6 Tokens (from `spec/design.md`)

| Token | Hex | Primary Role |
|---|---|---|
| **Slate** | `#1A2130` | Workshop backdrop, outer canvas, recessed wells, socket bores |
| **Panel** | `#253044` | HUD bar pills, machine housings, upgrade cards, modal panels, conveyor frame |
| **Brass** | `#E0A33A` | Riveter press, armed/reverse energy, primary CTAs (`ARMED`, `PLAY`, `CONTINUE`, `START SHIFT`), earned stars, hazard stripes |
| **Teal** | `#2BB3A3` | Cargo bolts, Till, forward belt chevrons, affordable `BUY` buttons, glowing legal riveter placement slots |
| **Ember** | `#E5553B` | Raiders, full hearts, scrap chute danger, warning badge fills (`SCRAP`, `NEED 1`, `!` diamond, padlock badge) |
| **Bone** | `#F3EBDD` | Primary light typography, specular dots, active HP pips, high-contrast labels on ember/dark fills |

### Supporting Value Shades (Same 6 Hues Only)

| Role | Hex | Usage |
|---|---|---|
| Deep Ink Outline | `#0E131D` | All thick chunky silhouettes, button borders, hard drop lips, text strokes |
| Deep Well / Deck | `#111622` / `#141A26` | Top bar background, recessed belt track, lever housing well, lower floor |
| Panel Highlight / Rim | `#32405A` / `#364662` / `#4D5D78` | Top specular strips on panels, inactive strokes, disabled borders |
| Muted Bone | `#B4BECE` / `#8C99AF` | Secondary labels (`SHIFT`, `NEXT BEAT`, card subcopy, unearned star text) |
| Brass Highlight / Shadow | `#F5C969` / `#A97018` / `#8C590F` | Top button bevel, bottom 3D button lip |
| Teal Highlight / Shadow | `#5DE0D0` / `#187A6F` / `#125951` | Bolt top bevel, selected card border, Till body, `BUY` button 3D lip |
| Ember Highlight / Shadow | `#FF826A` / `#A12D1A` / `#2B1519` | Raider dome specular, bottom armor shadow, scrap chute pit wall |

### Accessibility & Contrast Rules
- **Color is never the only signal:** Every status pairs color with shape, icon, pattern, or text (chevron direction, padlock + dashed border + `NEED 1`, cracked heart outline, hollow dashed unearned star, `!` diamond on endangered bolts).
- **Ember text rule:** Ember (`#E5553B`) text on Slate (`#1A2130`) is `4.4:1`, so ember text is used **only at `19 px` bold or larger** (e.g., Title tagline `"Hit the raiders."` at `22 px` weight `900`). All smaller warnings (`SCRAP`, `NEED 1`, `!`) use **Bone (`#F3EBDD`) on a solid Ember (`#E5553B`) fill**.

---

## 3. Typography

- **CSS font stack in `style-frames.html`:** `"Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, "Helvetica Neue", Arial, sans-serif`
- **Actual font rendered on Windows Chromium (used for all exported PNGs):**
  - `font-weight: 900` → **Segoe UI Black** (titles, HUD numbers, badges, buttons, card headings, star labels)
  - `font-weight: 700`–`800` → **Segoe UI Bold** (card descriptions, secondary HUD labels)
- **Studio rebuild equivalent:** Pair a heavy **Black** sans-serif (weight `900`) for display/HUD/buttons with **Bold** (`700`–`800`) for 1-line descriptions.
- **Hard floor on `390×844` portrait screens:** **Nothing below `12 px`**.

### Type Scale (`390×844` Portrait at 1×)

| Element | Size | Weight | Tracking | Color / Surface |
|---|---|---|---|---|
| Title wordmark (`RETURN` / `BELT`) | `52 px` / `54 px` | `900` (Black) | `3 px` / `8 px` | Bone / Brass with `3 px` `#0E131D` stroke |
| Big Shift-End cargo numeral (`6`) | `40 px` | `900` | `0` | Bone on Slate |
| Primary lever face (`ARMED`) / `PLAY` | `36 px` | `900` | `1.8–3 px` | Ink `#0E131D` on Brass |
| Loader countdown (`1`) / Hearts (`2 / 3`) | `25 px` / `26 px` | `900` | `0` | Ink on Brass / Bone on Slate |
| Primary CTA (`CONTINUE ▶`, `START SHIFT 3 ▶`) | `23–24 px` | `900` | `1.4 px` | Ink on Brass |
| HUD numbers (`5`, `8`, `11`) / Title tagline | `22–23 px` | `900` | `0–0.2 px` | Bone (Tagline line 2 Ember `22 px`, line 3 Teal `22 px`) |
| Shop card titles / `3 / 5` / `RETRY SHIFT` | `18.5–19.5 px` | `900` | `0–1.1 px` | Bone (Muted Bone when locked) |
| Modal header (`SHIFT 3 COMPLETE`) | `16 px` | `900` | `1.6 px` | Bone on Dark Teal |
| Belt status (`ARMED · REVERSE`) / `AFTER SHIFT 2` | `14 px` | `900` | `0.5–1.2 px` | Bone |
| Lever subline (`REVERSES NEXT BEAT`) / `PAR 7` / `BUY` | `13–13.5 px` | `900` | `0.8–1.1 px` | Bone on Slate / Brass / Ink on Teal |
| Card descriptions | `13 px` | `700–800` | `0` | Muted Bone (`#B4BECE` / `#8C99AF`) |
| Star criteria (`No breach`, `Bank 5`, `Bank 7 (par)`) | `12–12.5 px` | `800–900` | `0` | Bone (earned) / Muted Bone (unearned) |
| Micro-labels (`SHIFT`, `WORKSHOP`, `RIVETER`, `TILL`, `SCRAP`, `NEXT BEAT`, `◀ BACK`, `REARM ▶`, `PLACING`, `NEED 1`, `BOLTS BANKED`, `HEARTS LEFT`) | `12 px` | `800–900` | `0.5–1.3 px` | High-contrast pair (never `< 12 px`) |

### Cover Art Title Scale
- **Landscape (`1280×720`):** `RETURN` `96 px` (`letter-spacing: 4 px`), `BELT` `102 px` (`letter-spacing: 14 px`), `6 px` Ink stroke + `7 px` drop shadow. Verified legible at quarter size (`320×180`).
- **Square (`1024×1024`):** `RETURN` `112 px` (`letter-spacing: 8 px`), `BELT` `116 px` (`letter-spacing: 22 px`), `7 px` Ink stroke + `8 px` drop shadow. Verified legible at quarter size (`256×256`).

---

## 4. Stroke Widths & Corner Radii (`390×844` at 1×)

| Layer / Component | Stroke Width | Stroke Color | Corner Radius (`rx`) |
|---|---|---|---|
| Modal cards, hero buttons (`PLAY`, `ARMED`) | `3.5–4 px` | `#0E131D` | `20–26 px` |
| Workshop stage frame, Shop cards, lever strip | `3.2–3.5 px` | `#0E131D` (or `#5DE0D0` selected) | `16–20 px` |
| Machine housings (Loader, Riveter, Door, Till) | `3.2–3.5 px` | `#0E131D` | `11–15 px` |
| Entities (Teal Bolt, Squat Raider body & treads) | `3–3.5 px` | `#0E131D` | Rounded polygon / domed path |
| HUD pills, buy buttons, inner data boxes | `2.6–3.2 px` | `#0E131D` | `12–18 px` |
| Segment pills (`◀ BACK`, `REARM ▶`, `SCRAP`, `NEED 1`) | `2.4–2.8 px` | `#0E131D` / `#E0A33A` | `7–9 px` |
| Dashed zones (Scrap armed aura, legal slots, locked card) | `2.5–3 px` | `#E0A33A` / `#5DE0D0` / `#42526E` | `10–18 px` (`dasharray: 6 4` to `9 5`) |
| 3D chunky bottom lip offset on pressable buttons | — | `#8C590F` (brass) / `#125951` (teal) / `#0E131D` (card) | `+5` to `+9 px` vertical offset |
| Cover art (`1280×720` / `1024×1024`) | `6–8.5 px` | `#0E131D` | `26–34 px` (plaques/belts), `14–18 px` (hammers/pills) |

*Always use `stroke-linejoin="round"` and `stroke-linecap="round"` so outlines feel chunky and manufactured rather than sharp/wireframe.*

---

## 5. Portrait Layout Grid & Phone Safe Areas (`390×844`)

### Phone Safe-Area Margins (iPhone Dynamic Island + Home Indicator)
All four portrait screens reserve hardware safe-area strips with **background only** — nothing readable, interactive, or outlined (including borders and button drop shadows) enters these zones:
- **Top safe area:** **`59 px`** at 1× (`y = 0..59`; `177 px` at 3×) — clears Dynamic Island / camera cutout and status bar. On HUD screens (`01-gameplay`, `02-shop`, `03-shift-end`), the dark top-bar fill (`#141A26`) bleeds cleanly through `0..59`, while all HUD pills start below `59 px` (`y = 63..111`). On `04-title`, only the Slate grid and light cone occupy `0..59`; the logo crown begins at `y = 70`.
- **Bottom safe area:** **`34 px`** at 1× (`y = 810..844`; `102 px` at 3×) — clears the iOS home-indicator swipe strip so hurried taps never trigger swipe-home. All buttons and modal shadows end above `y = 810` (`y <= 806` + stroke `<= 808`).
- **Usable safe band:** **`y = 59..810`** (`751 px` tall at 1×; `2253 px` at 3×).

### Gameplay Vertical Breakdown (Inside the `751 px` Safe Band)
Follows `spec/design.md` one-handed portrait proportions while preserving maximum belt-stage size and taking most of the safe-area margin from the Reverse button:
- **Top Bar (`59..118 px`, `59 px` content band):** 3 pills at `y = 63..111` (`height = 48 px`): Hearts (left), Shift/Shop badge (center), Bolt counter (right).
- **Belt Stage (`126..552 px`, `426 px` — 57% of safe band):** Rounded workshop wall (`366×426 px`) with 7 equal belt cells (`x = 46..334`, `~41.1 px` per cell, **no cell numbers**), Loader above cell 0, Riveter strictly centered on cell 3 (`x = 190.5`), Workshop Door above cell 6 exit, Scrap Chute left of cell 0, Till box cleanly below cell 6 (`y = 432..504`), and `ARMED · REVERSE` banner (`y = 505..541`).
- **Lever Strip (`560..638 px`, `78 px` — 10% of safe band):** State pill + `NEXT BEAT` progress bar over 4 equal segments (`◀ BACK`, `◀ BACK`, `REARM ▶`, `REARM ▶`).
- **Reverse Button (`648..806 px`, `158 px` — 21% of safe band):** Full-width thumb target (`346×126 px` brass face inside `366×158 px` well) with mechanical side latch notches and status subline, stopping cleanly above the `34 px` bottom safe strip.

### Other Portrait Frames (Inside `[59, 810]`)
- **Shop (`02-shop`):** Top bar (`63..111`), Belt preview with glowing legal slots (`126..330`, `204 px`), 3 upgrade cards (`340..456`, `468..584`, `596..712`, `116 px` each), `START SHIFT 3 ▶` CTA (`724..804` including lip).
- **Shift End (`03-shift-end`):** Top bar (`63..111`), Summary modal card (`132..792`, shadow ending at `800`).
- **Title (`04-title`):** Logo emblem & crown (`70..246`), Workshop diorama (`272..560`), Tagline (`602..670`), `PLAY` CTA (`704..801` including 3D base).

---

## 6. Item Silhouettes & Geometry

1. **Cargo Bolt (Teal Hexagon):** Pointy-top regular hexagon (`r = 19 px` on belt, `3.5 px` `#0E131D` outline), Teal `#2BB3A3` fill, lighter `#5DE0D0` top bevel facet, darker `#187A6F` bottom edge, dark Slate `#1A2130` inner hex nut bore (`r = 7.5 px`) with a `2.2 px` Brass center pin. Distinctly tall/faceted vs the squat Raider.
2. **Raiders (Squat Red-Orange Crawler Bots):**
   - **Silhouette:** Wide domed armored shell (`44×37 px` on belt, `3.5 px` ink outline) in Ember `#E5553B`, top `#FF826A` specular band, `#A12D1A` lower skirt, dark rounded tank treads (`44×11 px`) with 3 metallic wheels, dark visor slit with Bone/Brass eye lights, and right-facing Brass + Bone ramming spikes pointing toward the Workshop Door.
   - **Threat variants (same family, increasing mass & pips):**
     - *Scrapper (2 HP):* Base dome + 2 pips (`40×16 px` bar above dome).
     - *Plated (3 HP):* Adds bolted shoulder plates + 3 pips.
     - *Brute (4 HP):* Taller twin-horned heavy brow + 4 pips.
   - **HP Pips:** Mounted directly above the chassis inside a dark `#141A26` capsule (`width <= 40 px` to stay strictly within one belt cell). Active pip = Bone `#F3EBDD` with Brass top highlight; lost pip = sunken dark Slate `#1A2130` with Ember rim/crack or `X`.
3. **Riveter Press:** Heavy slate housing (`88×72 px`) with Brass top crown (`RIVETER`), status gauge, twin guide rails, steel piston shaft, and a **Brass hammer press plate strictly `38 px` wide** (fitting entirely inside its `41 px` belt cell so adjacent raiders never read as under the press), plus a matching `38 px` Brass anvil plate embedded in the belt rail below.
4. **Loader Hopper:** Slate hopper (`82×114 px`) with tapered chute funnel over cell 0, recessed dark preview bay showing the next suspended Teal Bolt (or incoming Raider), and a chunky Brass countdown pill (`↓ 1`).
5. **Scrap Chute:** Left-side dark Ember-lit pit (`#2B1519`) with red/dark diagonal hazard jaw lip, double downward Ember chevrons, and a solid Ember `SCRAP` pill (`12 px` Bone text) seated cleanly below the chute/belt line.
6. **Workshop Door & Till:** Armored vertical slate gate (`44×168 px`) with recessed steel panels and a Teal status lamp above cell 6; standalone Teal/Dark-Teal `TILL` box (`58×72 px`) seated cleanly below the belt's right end cap (`y = 432`) with `12 px` Bone `"TILL"` label and Teal hex icon.
7. **Shop Upgrade Icons:**
   - *Second Riveter:* Mini T-profile hydraulic press (Brass crown + steel shaft + Brass hammer head).
   - *Chute Net:* Tapered Teal wire-mesh catch basket with a Teal hex bolt caught inside.
   - *Door Plate:* Brass-rimmed Slate shield emblem bearing an Ember heart.
8. **Hearts & Stars:**
   - *Heart:* Full Ember `#E5553B` with soft `#FF9B88` top-left shine vs lost dark `#1A2130` hollow heart split by a jagged Ember crack line.
   - *Star:* Full Brass `#E0A33A` 5-point star with `#F5C969` upper facet vs dark Slate `#1A2130` outline star with dashed inner star line.

---

## 7. Indicator Definitions (Gameplay & UI Signals)

| Indicator | Exact Meaning | Visual Form (Redundant Signals) |
|---|---|---|
| **Belt Chevrons (`◀` / `▶`)** | **Shows the next move's direction.** Teal `▶` when next beat moves forward (normal / rearm); Brass-Amber `◀` (Bone-white over hazard stripes) when armed or reversing. | Arrowhead direction + color shift + belt banner text (`ARMED · REVERSE`). |
| **Scrap Warning Mark (`!` diamond + dashed halo)** | **Appears on any bolt that the armed reverse pulse will scrap** (any bolt on cell 0 or cell 1 when the 2-beat reverse pulse is armed). | Ember diamond with Bone `!` above the bolt + dashed Ember hex ring around the bolt + dashed Brass/Ember aura framing cells 0–1. |
| **Hazard Stripes (Cells 0 & 1)** | Permanent 2-cell scrap danger zone at the left end of the conveyor. Any bolt inside this zone when a 2-beat reverse runs will fall into the scrap chute. | High-contrast 45° Brass/Slate diagonal stripes on belt cells 0 & 1 (no cell numbers). |
| **Loader Countdown (`↓ 1`)** | Beats remaining until the next scheduled drop (bolt) or boarding (raider) lands on cell 0 before movement. | Downward arrow + large black numeral on Brass pill + drop chevron under funnel. |
| **Lever Strip & Reverse Button** | Displays the **currently animating beat** across the 4-beat committed cycle (`◀ BACK`, `◀ BACK`, `REARM ▶`, `REARM ▶`) and shows `READY` **only when a tap will be accepted**. | Lit segment border/fill + state badge word (`READY` / `ARMED` / `PULSE ACTIVE` / `REARMING`) + Reverse button face color, arrows, and subline. |
| **Glowing Riveter Slots (Shop)** | Legal cells (`1, 2, 4, 5`) where a Second Riveter can be placed when the Second Riveter card is selected (`PLACING`). Excludes cell 0 (loader), cell 3 (built-in riveter), and cell 6 (door). | Dashed Teal vertical slot frames + Teal `+` circles + downward placement arrows + active Teal border linking the Shop preview to the selected card. |
| **Too-Expensive Shop Card** | Upgrade costs more bolts than the current wallet (e.g., Door Plate 2nd tier at `9` bolts with wallet `8`). | Dashed slate card border + Ember/Bone padlock badge + muted icon + Bone-on-Ember `NEED N` pill. |
| **Shift-End Star Criteria & Par Bar** | Shows exact goal under each star (`No breach`, `Bank 5`, `Bank 7 (par)`) and how close cargo banked came to par. | Filled Brass vs hollow dashed star + direct caption under each star + 8-notch Teal cargo bar with Brass `PAR 7` marker line. |
