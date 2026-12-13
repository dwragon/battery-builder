# Battery Builder

> 🇷🇺 **Русская версия:** [README.ru.md](README.ru.md) — the full documentation in Russian. The app UI is bilingual (Russian / English): pick the language with the 🌐 selector at the top of the window; by default it follows your system language.

A planner for battery packs made of cylindrical cells (18650, 21700 and any other size). It fits the layout to the case shape, arranges the S/P groups, shows the strip and polarity, and produces holder STLs and a PDF report.

The whole project is a single HTML file: no installation, no server, no internet. No data is sent anywhere.

## Screenshots

![Main window: layout, groups, strip, BMS, results panel](images/ui_main.png)
*Main window: honeycomb layout, S/P groups, strip and polarity, BMS, warnings and statistics.*

![3D view with balance wiring](images/3d.png)
*3D view: groups in colour, B−/C−/balance marks on the BMS, balance wires as a ribbon with 90° branches and the longest wire length.*

![Printable cell holder](images/holder.png)
*Cell holder generated for printing (STL).*

![Printable case with marks and wires](images/case.png)
*Case view: slanted-lid profile, cutouts, and the BMS and balance-wire marks.*

## Getting started

Open `battery_builder.html` in a modern browser. Enable hardware acceleration for smooth 3D.

## Features

- **Case:** rectangle, triangle or arbitrary outline.
- **Case profile:** straight, Hailong with a slanted lid and taper towards the bottom, or frame style.
- **CAD-style dimensions:** side length and angle, horizontal, vertical, parallel, perpendicular, angle between sides.
- **Load test and heating:** strip / bus loss, weld loss, voltage drop and temperature rise at a given current, with a loss / heating overlay and comparison of copper, nickel, nickel-plated steel, stainless and their copper stacks across thickness and width.
- **Cells:** presets 18650, 21700, 26650, 32700, 4680 or a custom size.
- **Layout:** honeycomb, grid, or ready-made modular holders of your own size.
- **S/P:** simple placement, smart placement (maximum parallel and series contacts) or manual.
- **Group layout:** "smart" (dense groups, B−/B+ close together) or "factory" (columns, large strips as in commercial packs).
- **Strip:** drawn as separate pieces in different colours; the report gives length, piece count and the B−…B+ distance.
- **Copper buses:** bus islands following the layout, exported as PDF 1:1, SVG and DXF for cutting.
- **Strip modes:** all contacts or an economical variant, with total length estimate.
- **BMS:** on top or bottom on the cell ends, on the side of the cell cans, or next to the cells. The "Contacts to BMS" checkbox brings the B− and B+ leads to the board.
- **Preview:** top and bottom views, 3D, holder alone, and the case with click placement.
- **Ruler:** distance, ΔX, ΔY, angle, gap between cells.
- **Export:** bottom and top holder STL, ZIP of parts for the printer bed, case as STL and STEP, PDF, project as JSON.
- **Interface language:** Russian or English (auto-detected from the system, switchable in the window).

## Workflow

1. Choose the cell, set S, P, capacity, allowed cell current and load current.
2. Set the case shape, depth and wall clearance.
3. Choose the layout and place the BMS.
4. Clear the red warnings.
5. Press "Smart placement". Do this last: changing the layout recomputes the groups.
6. Case: choose a profile, press "Build case", and in the "Case" view place cutouts and ears by clicking on the part.
7. Check the top and bottom views and adjust groups by hand if needed.
8. Save the project, export the PDF, holder STLs and the case.

The latest state is also kept in the browser, but saving the project to a file is more reliable.

## Controls

| Where | Action | What it does |
|---|---|---|
| 2D view | wheel | zoom |
| "Move" | drag empty space / BMS | pan the view / move the board |
| "Outline and sizes" | drag a side or point | edit the outline, keeping constraints |
| | click, then Shift+click | selected and reference side |
| | double-click a side / point | add / delete a point |
| | Ctrl+Z | undo an outline change |
| "Draw outline" | clicks or length and angle | new outline; Enter closes, Esc cancels |
| "Assign groups" | click a cell | group number from the field, 0 removes the cell |
| "Place BMS" | click | place the board; in side mode it snaps to an edge |
| | Alt | side board without snapping |
| "Ruler" | two clicks | measure; Esc resets |
| "Case", "Cutout" | click a wall or the lid | place a cutout from the menu |
| "Case", "Ear" | click a wall | place a mounting ear |
| "Case", "Inspect" | click a C…/E… tag | show its row in the list |
| 3D and "Holder" | drag / Shift+drag / wheel | rotate / pan / zoom |

## Printing holders

- First print a test piece for 3–4 cells and tune the "fit tolerance".
- A wall thinner than 0.8 mm with a 0.4 mm nozzle comes out fragile.
- The top holder is exported mirrored. Print it flange-down and flip it when assembling.
- In the ZIP, shared walls at the joints are split in half so the parts can be glued.
- Print the PDF template at 100% scale and check the 100 mm calibration bar.

## Group layout and strip

The group layout is chosen in the "Layout and holder" section:

- **smart (contacts)** — groups are packed densely and B− and B+ are brought close. Better for parallel contacts, but the strip breaks into more pieces.
- **factory (columns)** — every parallel group is a whole column of cells, as in commercial packs. The strip lies in large W-shaped pieces and the series links have maximum contact, but B− and B+ end up at opposite ends — the program warns you about it.

The right panel shows the strip length, the number of separate pieces and the distance between B− and B+. On the 2D view the strip is drawn as separate pieces in different colours, so you see solid strips rather than a "fence" of segments.

By default a group is a **connected** piece of cells: it cannot be broken, neither manually ("Assign groups") nor by smart placement. The **"Allow broken groups"** checkbox permits this when it makes strip routing easier.

Group numbering is flipped automatically: the chain is read from the end nearest the board's B−/C− pad, so the pack negative lands on the correct side.

### Contacts to the BMS

The BMS section has the **"B−/C− on the board"** selector — the side of the board that carries the negative pads (left, right, top, bottom). The pack negative (group 1) is routed to this side, the positive to the opposite one.

The **"Contacts to BMS"** checkbox applies this to the layout: group 1 is placed nearer the negative pad, and the **"Place board at negative"** button picks the board rotation and position so that B−/C− end up at the pack negative.

The board is repositioned automatically when the layout changes (shape, packing method, S/P). If you drag it with the mouse, the position is fixed and auto-placement leaves it alone — you can bring automation back with the "Place board at negative" button or by changing the B−/C− side.

**Click in 3D.** In the "3D" view there are the **"B−"**, **"C−"** and **"Balance"** buttons at the top: pick one and click on the pack — a mark appears at that spot and the point is stored in the project. Marks are visible in 3D and in the top/bottom views. "Remove marks" clears them. The marked B− point is used as the lead pad: the pack negative is routed to it. Marks are attached to the BMS board and move with it.

The view draws dashed conductors from the end groups to the pads with their lengths, and the statistics contain a "Leads to BMS" row.

The layout brings the chain ends (group 1 and group S) together, and the board is placed between them so that the negative pad faces the negative and the positive pad faces the positive. Both leads therefore come out short, instead of one being right next to the board and the other running across the whole pack.

### Copper buses (cutting template)

The "Copper buses" section builds flat bus islands following the group layout — the copper pads that are welded to the cells.

- **Bus width** — width of the strip between cells.
- **Cell pad** — diameter of the circle over each cell.
- **Weld hole** — hole diameter (0 — no holes).
- **Show buses in the view** — draw the islands on top of the layout.
- **Labels and sheets.** Every island is labelled with the groups it connects ("Gr. 3+4"): in the PDF and SVG the label follows the interface language, in the DXF it is a separate LABELS layer in Latin letters ("G3+4"). The PDF lays islands out on A4 sheets whole, without cutting along page borders: each island is rotated to take the least room and packed tightly (top and bottom may share a sheet, the side is shown in the label). Only an island that does not fit a sheet even rotated is split into parts.

Export:

- **PDF 1:1** — islands on A4 sheets at 100% scale with a 100 mm calibration bar, split into sheets automatically. Print without "fit to page" and cut with scissors.
- **SVG** — outlines in millimetres, suitable for a plotter or laser cutter.
- **DXF** — polylines on layers TOP and BOTTOM, opens in CAD and cutting software.

Both sides of the pack are exported together: the top one first, the bottom one below with a caption.

### Balance wires

In the "Case" view the **"BMS"** tool places the B−, C− and balance connector marks by clicking on the case (a menu offers "B− here", "C− here", "Balance connector here"). The marks are stored in the board's own axes `{lx,ly,z}` and move with it; the pack pulls its negative towards B−.

The wires run as a ribbon: from the connector two trunks go round the pack along its outline in opposite directions, and at each tap the wire leaves the trunk at 90° towards the contact (a tap takes the nearer side along the outline). Wire length = path along the trunk + branch + height change + the "Balance wire slack" (25 mm by default). The longest wire and the total are shown in the warnings, per-wire lengths in the PDF ("Connection order…").

### Load test and heating

The "Load test and heating" panel simulates the strip / copper buses under current, in the spirit of dedicated bus-bar analysis tools.

- **Run test** — current (50 A by default) is injected at B+ and taken out at B−. Each bus island is meshed with a square grid (1 mm by default); every cell is a "weld + internal resistance + weld" branch between its top and bottom bus. Result: strip loss, weld loss, cell self-heating (I²R), voltage drop, pack resistance, spread of the cell currents, and a **Junctions** table (watts, mV, mΩ and peak temperature rise per group pair).
- **Overlay** — "losses (density)" or "heating" is painted over the buses in the 2D view (with a legend); the overlay disappears when the layout changes.
- **Materials** — copper, nickel, nickel-plated steel, stainless steel and the stacks nickel + copper, stainless + copper, nickel-plated steel + copper (base layer thickness + copper layer thickness). Typical handbook resistivities and conductivities are used.
- **Compare** — "materials × thickness" and "materials × width" tables (up to 8 values each, space-separated); the minimum loss is highlighted green, hot cells (rise above 30 °C) are orange. Runs go in parallel Web Workers at a coarser mesh (≥ 1.2 mm).
- Terminals: ideal pads on the outer plates of the first and last groups (at the BMS pads if "Contacts to BMS" is on).

Model assumptions: steady state, all cells at the same state of charge (EMFs cancel), no radiation, no cell heating unless you set "Cells warmer than air", convection on both faces. The results are for comparing options, not for certification — check the weld resistance and cell resistance against your own measurements.

## If something does not work

The right panel has the **"Log and report a bug"** button. It shows the environment (browser, hardware, WebGL, cores, localStorage) and an action log with timings.

A short **self-test** runs at startup: ClipperLib, earcut, Geom, Enclosure, WebAssembly, atob, Worker from a Blob. The log lists which item fails — that is usually enough to find the cause (for example WebGL disabled, Workers or WASM blocked).

- **Copy log** — paste it into a chat or an e-mail;
- **Report on GitHub** — opens a new-issue form in [dwragon/battery-builder](https://github.com/dwragon/battery-builder/issues/new) with the log already inserted; just press "Submit".

If the page did not start at all (old browser, failure), after 6 seconds an "Application did not start" panel appears by itself with the same log and buttons — the cause is visible without the console.

Yandex Browser on macOS is Chromium-based and should behave like Chrome. If it does not, the log shows at once whether WebGL, WebAssembly or Workers are disabled.

You need Safari 13.1+, Chrome/Edge 80+ or Firefox 74+.

## Limitations

- Only cylindrical cells in a single layer, all parallel to each other.
- Group placement is heuristic: a good result, but not necessarily the best.
- In a 4P grid a group cannot touch all the others: a dense 2×2 block gives 4 contacts out of 6. In return every series link gets 2 or more contacts — no link is left at a single cell.
- Parallel and series contacts are limited by the lattice geometry. In a honeycomb at 4P "every cell to every cell" is impossible (the maximum is a rhombus: 5 of 6 contacts), and a full "4 to 4" link between all groups needs a "tail" group with one weak cell. "Smart placement" picks a point on the Pareto front: parallel groups as dense as possible while every series link has at least 2–3 contacts out of P. The result is shown in the message after the calculation and in the warnings.
- Pack thickness is an estimate: strip, insulation and wires are accounted for approximately.
- Thermal behaviour and voltage drop on the strip are not calculated.
- STLs were checked for watertightness on test shapes. Check the fit with a test print.

## Safety

The program does not replace checking the circuit and does not guarantee a safe build. Li-ion cells can catch fire when shorted.

- Check every group with a multimeter before connecting the BMS.
- Put insulating rings on the positives and spacers between the strip, the cells and the BMS.
- Use a fuse and a BMS suitable for the current and the number of S.
- Use identical, tested cells.

## Building from source

Only Python 3 is needed: the page is assembled from separate files, and the libraries (clipper, earcut, manifold) are shipped ready-made in `vendor/`.

```bash
python build.py            # creates battery_builder.html
node test.js               # layout and holder STL watertightness ("open":0 — no gaps)
node test2.js              # smart placement and constraints
node tools/test_case.js    # case: profiles, cutouts, standoffs, splitting for the bed
node tools/check_contacts.js   # parallel contacts of smart placement (before/after)
node tools/check_parpen.js     # correctness of the incremental density score
node -r ./tools/preload.js tools/check_sim.js    # load-test solver: analytic resistor, material ordering
node -r ./tools/preload.js tools/check_algo.js   # layout regressions: group hang, lattice accuracy, factory layout
node tools/ui_test.js      # page in headless Chrome: clicks in 3D, screenshots in tools/shots
```

`test.js` and `test2.js` take clipper/earcut from `vendor/`, so they run as `node -r ./tools/preload.js test.js`. `tools/ui_test.js` needs Chrome or Edge and runs without installing anything else.

| File | Contents |
|---|---|
| `geom.js` | layout, groups, optimizer, constraints, holder grid, STL |
| `sim.js` | load test and heating of the strip / buses (Web Worker solver) |
| `case.js` | case: profile, shell, split, cutouts, ears, BMS standoffs, STEP |
| `app.js` | interface, 2D and 3D views, clicks on the case, PDF, files |
| `gl.js` | WebGL 3D |
| `i18n.js`, `i18n_en.js` | language selection, `t()` helper, English dictionary |
| `index.src.html` | markup and styles |
| `build.py` | assembly into one file |
| `vendor/` | clipper-lib, earcut and the manifold engine (js + wasm in base64) |
| `tools/` | tests, splitting the built file back into sources, screenshots |

## Third-party libraries

- [clipper-lib](https://www.npmjs.com/package/clipper-lib), Boost Software License.
- [earcut](https://github.com/mapbox/earcut), ISC, © Mapbox.
- [manifold-3d](https://github.com/elalish/manifold) (WebAssembly), Apache License 2.0, © The Manifold Authors — boolean operations on meshes for the case.

## Case for 3D printing (STL and STEP)

The "Case" view and the "Case (3D printing)" section on the left. The shell is built from the outline in "Case (inside)" (frame triangle, rectangle or custom shape) and the depth. The outer wall follows the outline; the wall, bottom and lid go inward.

The **"Minimize case"** button fits the outline to the current S and P and the BMS position: if the case is larger than needed it shrinks it, if smaller it **grows** it, until all cells and the board fit. The shape is preserved (a rectangle stays a rectangle, a triangle a triangle, an outline is scaled proportionally), the board stays roughly where it is and is pushed inward if it sticks out. It works for all BMS positions, including "in plane" and "on the side of the cell cans" — room for the board is reserved in the calculation. The size is minimal not only by slot count: the starting group layout must be workable (groups connected, neighbouring groups touching), otherwise the case grows slightly. For a rectangle, width and height are shrunk independently (other shapes keep their proportions), and the board holds to the nearest wall. Then a short trial anneal looks for "necks" (links between neighbouring groups with fewer than two contacts) and, if needed, enlarges the case by up to +20% until they disappear; this takes a few seconds.

### Case profile

| Profile | Appearance | Use |
|---|---|---|
| straight | vertical walls, rounded edges | ordinary box, rack, frame |
| Hailong | slanted lid, walls tapering to the bottom | bottle-style Hailong packs (as in the photo) |
| frame | thicker wall, smaller rounding, no slope | bicycle frame triangle |

- **Slanted lid, mm** — how much the top and the lid joint rise from one edge to the other. The top, the cavity ceiling and the joint planes are tilted equally, so the lid thickness is the same along its length.
- **Slope axis** — along X or Y.
- **Taper towards the bottom, mm** — how far the outer walls are drawn inward at the bottom. The taper is limited: at least 0.8 mm of wall must remain at the bottom.
- A preset sets typical values; everything can then be tuned by hand. With a slanted lid the top edge is not rounded (the slope cuts it off); the bottom one stays.

### Cutouts and ears

The "Cutout" and "Ear" buttons at the top work in the "Case" view: a click on a wall or the lid places the part at the cursor point. On a wall the position is measured along the outline side (offset along the side and height from the bottom), on the lid by X and Y. An ear is placed at once; a cutout via a menu of ready-made sizes.

Ready-made sizes: XT60, XT90, Anderson 50A, DC 5.5×2.1, DC 4.0×1.7, USB-A, USB-C, buttons Ø12/Ø16/Ø19, lock cylinder Ø16/Ø19, key switch 12×16, XLR Ø24, cable glands PG7/PG9/PG11, display 60×25. Sizes are typical, from connector datasheets: check them against the real part, and "Cutout clearance" adds the fit.

The list of cutouts and ears under the fields shows C1, C2… and E1, E2… — the same tags are on the 3D case, next to the side numbers. A click on a tag highlights its row. A row can be deleted with the cross in the list.

Line format (can be edited by hand):

```
side 2 120 40 xt60        side 2, offset 120 mm from its start, 40 mm from the bottom
side 1 60 30 round 16     round button Ø16
top 200 100 display       cutout in the lid at X and Y
1 80                      ear on side 1 with an offset of 80 mm
```

### Lock, screws, BMS

- Split into two halves: flat joint or tongue-and-groove lock (height, clearance). Tie screws are bosses in the bottom and lid with a countersink for the head; extra screws every N mm along the outline.
- BMS on the cells: "Insulation under the board" and "Board standoffs" count towards the pack thickness, "Standoffs in the case" prints four M3 standoffs in the bottom or the lid. Standoffs that fall outside the cavity are not built — you get a warning.
- Warnings on the right: cells outside the cavity, thin walls, a cutout beyond the wall, excessive depth, small parts when splitting.

### Splitting for the printer bed

Pieces are cut by actual volume, not on a uniform grid: if a triangle corner would give a tiny sliver, the cut is moved towards equal volumes. The warning shows how many parts result and what percentage the smallest one is. The joint is a step with an overlap for glue.

### Export

- "Case: STL (ZIP)" and "Case: STEP (ZIP)". The lid is already flipped in the export. STEP has flat faces and a closed solid in mm; it opens in Fusion 360, FreeCAD, SolidWorks.
- Viewing: "Explode parts" and "Section".

### Limitations

- Side walls are straight over their height: the taper is a shift inward, not an angle.
- Edge rounding on the top is disabled with a slanted lid.
- Walls are never thinner than 0.8 mm at the bottom even with a large taper.
- Cutout sizes are typical, not from the drawing of a specific connector.

## Collapsible panels

The ◧ / ◨ buttons in the top row hide the left settings panel and the right results panel (the canvas stretches); the "Side N" window title collapses on click. The state is kept in localStorage (`bbui`).

## Interface language

The **🌐 Auto / Русский / English** selector at the top left of the window switches the language. "Auto" uses the system/browser language (`navigator.language`: ru, be, uk, kk → Russian, anything else → English); the choice is stored in the browser and applied by reloading the page (the project is saved first). The strings live in `i18n.js` (logic) and `i18n_en.js` (English dictionary: key — the Russian text, `{}` — an interpolated value); new messages in the code are wrapped in `t('text')` / ``t`text ${x}` ``. PDF, SVG and DXF output follows the chosen language too.
