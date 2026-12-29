---
name: harshy-design-system
description: Harshy's cross-platform look and feel. Use it to design, redesign, restyle or review the UI of any of Harshy's apps, so phones look like phone apps and PCs like PC apps.
---

# Harshy Design System

This is the look, feel and layout rules Harshy built and tuned in Gatekeeper, written so any project can use them without seeing that repo. Use it for every UI task in Harshy's apps: new screens, redesigns, restyles, theme work and design reviews.

The one idea above all others: **each device gets its own design.** A phone app looks and behaves like a phone app. A PC app looks and behaves like a PC app (Windows desktop app, web dashboard on a computer, browser extension). They share the same pages, words, colours and icons, and their layouts are separate. A PC screen that is a stretched or "responsive" phone layout is a failure, however neat it looks.

Harshy rates harshly and aims for 9/10. When in doubt, choose the denser, calmer and better-aligned option.

## How to use this skill

1. **Read the project first.** Find its stack, its existing tokens and its shell (navigation, page frame). Say which platforms it ships on.
2. **Map the screens per device.** List every page, sheet, dialog, menu, empty or error state and window, once for phone and once for PC.
3. **Set up tokens before screens.** Put the values below into the project's own token format (CSS variables, Tailwind config, Compose theme, Flutter ThemeData). Phone tokens are the base. PC tokens override them at the PC breakpoint or in the desktop shell. Components use tokens only, never raw colours, sizes or one-off spacing.
4. **Build the two shells**, phone and PC, then move screen by screen.
5. **Check each screen** against "Review checklist" at the end. Screenshot phone at 412 px wide and PC at 1280 and 1920 px, light and dark, in at least two accents.
6. Follow the project's own process rules (CLAUDE.md and the owner's message) over this skill's process. This skill decides how things look and behave, not how much work to do.

## Product feel

- Calm, trustworthy, informative, rewarding. Never shaming, nagging or "watching over you".
- Rewards are rare, earned moments. No streak pressure, slot-machine loops or nudges to come back.
- **No needless steps.** New things open ready to use. No "empty state, then press Add" hops when the thing could just exist.
- **No Save buttons.** Everything auto-saves. Show a quiet saved state if needed. Buttons name their action ("Change password", "Sign out"), never "Save" or a vague "Continue"/"OK".
- **Controls never move.** Stable layout; nothing jumps when data loads (skeletons with the real heights, reserved space for messages; a centred sheet grows downward only).
- **Names say what things are.** Plain words, no jargon, no over-explaining. Design for a new user. Never put the owner's own data in UI examples or screenshots; use sample data.
- **Errors** say the problem in plain words and the next step, with that step as a button when there is one. Never show raw server errors. Busy labels say what is happening ("Signing in…"), never "Please wait".

## Harshy's dislikes (never do these)

- A PC layout that is a responsive phone layout: phone-sized buttons, cards stacked in one column, bottom sheets, giant padding.
- Huge titles, and M3 Expressive colours or type.
- Duplicate navigation or duplicate settings (the same setting in two places).
- Hidden gestures as the only way to do something.
- Too much padding, wasted space inside a box, a tile that shows little for its size.
- Small tap targets.
- Things that open far from where you tapped or clicked.
- Save buttons, needless pop-ups on desktop, needless confirmation steps.
- Misalignment: two alignment rules in one block, rows that don't line up across columns, uneven gaps, padding that differs top/bottom vs left without reason.
- Text or values spilling out of their box (wrap or shorten inside the tile instead).
- Glass, blur, thin grey lines and grey text when the style is meant to be warm (it reads as a "tech dashboard").
- Colour used for decoration. Colour means selection or meaning.

## Foundations (both devices)

### Typeface and type scale

Roboto (fallback `system-ui, 'Segoe UI', sans-serif`), weights 400 and 500 only in the Standard style. Numbers use tabular figures (`font-variant-numeric: tabular-nums`).

Phone uses the Material 3 baseline roles:

| Role | Size/line | Weight |
| --- | --- | --- |
| headline-small | 24/32 | 400 |
| title-large | 22/28 | 400 |
| title-medium | 16/24 | 500 |
| title-small | 14/20 | 500 |
| body-large | 16/24 | 400 |
| body-medium | 14/20 | 400 |
| body-small | 12/16 | 400 |
| label-large | 14/20 | 500 |
| label-medium | 12/16 | 500 |

The biggest title on a page is title-large (22). Display sizes are reserved for one hero number, never for page titles. PC sizes are in "PC" below.

### Spacing

4 px grid: 4, 8, 12, 16, 20, 24, 28, 32. Nothing off-grid.

### Shape

Corner scale: 4, 8, 12, 16, 20, 28, full (9999). Per component values are in each device section.

### Colour

Material 3 colour roles generated with Google's `material-color-utilities` (`SchemeTonalSpot` from a seed; `SchemeMonochrome` for Mono, `SchemeFidelity` for Midnight). Light, dark and system themes. The user picks one of **12 accents**:

| Accent | Seed | Light primary | Dark primary |
| --- | --- | --- | --- |
| Purple (default) | #6750a4 | #65558f | #cfbdfe |
| Blue | #495d92 | #495d92 | #b2c5ff |
| Teal | #006b5e | #006b5e | #83d5c5 |
| Green | #3c6939 | #3c6839 | #a1d399 |
| Olive | #576421 | #576421 | #bfce7f |
| Amber | #7a590c | #7a590c | #ecc06c |
| Orange | #8c4f26 | #8c4f26 | #ffb68b |
| Rose | #8d4a5a | #8d4a5a | #ffb1c1 |
| Brown | #805611 | #805611 | #f5bc6f |
| Slate | #526067 | #0f6681 | #8ad0ee |
| Mono | #1b1b1b | #000000 | #ffffff |
| Midnight | #213050 | #0a1b3a | #b7c6ee |

Generate all roles (primary, on-primary, primary-container, on-primary-container, secondary…, tertiary…, error…, surface, on-surface, surface-variant, on-surface-variant, surface-container-lowest/low/container/high/highest, outline, outline-variant, inverse…) per accent in light and dark with a script, never by hand. Add custom roles: **success** = the accent's primary set; **warning** = tertiary set (error set on warm accents: Amber, Orange, Rose).

Purple baseline for reference: light surface #fdf7ff, on-surface #1d1b20, on-surface-variant #49454e, outline #7a757f, outline-variant #cac4cf, containers lowest→highest #ffffff #f8f2fa #f2ecf4 #ece6ee #e6e0e9, primary-container #e9ddff; dark surface #141218, on-surface #e6e0e9, containers lowest→highest #0f0d13 #1d1b20 #211f24 #2b292f #36343a.

Rules:
- Tonal surfaces carry depth. Dark mode lifts with lighter surfaces, not shadows.
- Colour only for selection and meaning. Text uses on-surface or on-surface-variant, never a data colour.
- Data colours keep their meaning in every theme. Example of a fixed rating scale, bad → good: #c62828, #e8710a, #c49000, #8d8892 (neutral), #4f9a8c, #2e8540, #1b6b31. Series palette in a fixed order: #1a73e8, #e8710a, #12a4af, #d01884, #7b52d6, #1e8e3e, #c49000, then grey #c9c4cf for "everything else".
- Contrast WCAG 2.2 AA in every accent × light/dark. Check with a script over all 24 combinations.
- Persist the theme and accent locally so the sign-in screen and first paint use the user's last choice (no light flash for a dark-mode user).

### Icons

Material Symbols / Material Icons (on the web, `react-icons/md`). Outlined by default; **filled for the active navigation item**. Every icon-only button has a tooltip (PC) or an accessible label (both).

### Elevation

Three shadow levels, used only for things that float (menus, dialogs, snackbars, a dragged item). Material values: level 1 `0 1px 2px rgb(0 0 0/.3), 0 1px 3px 1px rgb(0 0 0/.15)`, level 2 `0 1px 2px rgb(0 0 0/.3), 0 2px 6px 2px rgb(0 0 0/.15)`, level 3 `0 1px 3px rgb(0 0 0/.3), 0 4px 8px 3px rgb(0 0 0/.15)`.

### Motion and haptics

- Easing `cubic-bezier(0.2, 0, 0, 1)` for entering and reacting; emphasized-decelerate `cubic-bezier(0.05, 0.7, 0.1, 1)` for things arriving; springs for gestures and anything interruptible (sheet drag, swipe, toggles).
- Durations: tap feedback 80-120 ms, small state changes 150-200 ms, sheets and page changes 250-350 ms, celebrations 600-1200 ms and rare.
- Animate transform and opacity only.
- Frequency rule: something seen 100+ times a day (taps, list rows, tab switches) gets no animation beyond its state layer. Occasional things (sheets, toasts) get standard motion. Rare moments (milestones) may delight.
- Haptics (phone): light tick for toggles and selection, firmer for confirm and destructive or blocking actions, soft pulse for a rare milestone. Never for routine taps or notifications.
- `prefers-reduced-motion`: no slides, sheets sliding, shimmer or spinning; state changes stay instant and visible.

### Accessibility

WCAG 2.2 AA. Labels tied to inputs, errors linked (`aria-describedby`, `aria-invalid`). Focus moves to the new view on view changes (first field on PC, headline on phone). Every flow works from the keyboard on PC.

## Phone

The phone is a thumb-first native app, even when it is a web view inside an Android shell.

**Frame**
- Edge to edge: top app bar and bottom navigation reach the screen edges and draw under the system bars (handle insets).
- Top app bar 64. Bottom navigation bar 80 with **4 destinations**, shown on top-level pages only; deeper pages have a back arrow instead.
- 16 page gutter, 24 between sections, 16 card padding.
- Primary actions within thumb reach (bottom half). FAB 56 when a page has one main "create" action.

**Sizes**
- Minimum target 48 (44 absolute minimum); a 40 px visual control sits on a 48 px hit area.
- Buttons 40 tall, fully rounded. A page's single main button (sign in, onboarding) can be 56.
- Text fields 56, outlined, 4 corner. Chips 32, 8 corner. Switch 52 × 32.
- List rows 56 (one line), 72 (two), 88 (three). Cards 12 corner. Dialogs 28 corner.

**Behaviour**
- Dialogs become **bottom sheets** on a phone. Menus, pickers and popovers open **anchored to the tapped control**, never in a far corner.
- Sheets can be dragged down to close and also have a visible close or back control (no gesture-only paths).
- Long lists scroll under a fixed bar; the page title stays title-large at most.
- Don't autofocus fields on a phone (the keyboard covers the page before the user has read it).
- One column, generous but not wasteful: if a card shows one line, it should be one line tall.

## PC

A PC app is designed for a mouse, a keyboard and a screen at arm's length. Same colour roles and icons as the phone, set smaller and denser. Apply these at the PC breakpoint (861 px and wider in a web app), always in desktop app windows, and in browser extension popups.

**Frame**
- One window: a **sidebar 216** wide (collapses to a **56 rail** under 1100 px), a **48 title bar** that never scrolls and holds the page's name and its controls, and one sheet of work.
- In a desktop app (Electron, Tauri) the title bar is the window's own title bar, with the window controls.
- Surfaces: the frame is surface-container-low and the work sheet is surface-container-lowest (dark: frame surface, sheet surface-container-low, wells surface-container, floating things surface-container-high).
- Panes scroll on their own and are split by **hairlines** (outline-variant at ~62% opacity light, ~70% dark), not by tinted blocks.
- Floating things (menus, popovers) use `0 0 0 1px <hairline>, 0 8px 24px rgb(0 0 0/.14), 0 2px 6px rgb(0 0 0/.08)` (dark: `0 0 0 1px <hairline>, 0 12px 32px rgb(0 0 0/.5)`).
- Use the width: list + detail, side-by-side panes, a whole day's dashboard in one window without scrolling.

**Type (PC overrides)**

| Role | Size/line | Weight |
| --- | --- | --- |
| page or pane heading | 14-16/20-24 | 500 |
| title-medium | 14/20 | 500 |
| body / labels | 13/18 | 400 / 500 |
| second line, captions | 12/16 | 400 |
| the one number a page is about | 28/36 | 400 |

Tracking 0 on PC.

**Sizes**
- Controls 32 tall; a small button inside a row 28. Fields 36 (32 dense). Chips 28.
- Rows 30-32 (one line), 40 (two lines), 48-64 for rich rows.
- Corners 6 for buttons, fields and rows; 8 for cards and menus.
- Switch 36 × 20. A control drawn smaller still answers over a 28-32 px hit area.
- A selected segment in a segmented button has no check mark.
- Gutter 20, section gap 20, card padding 12 × 16.
- Focus ring 2 px primary, 1 px offset.

**Layouts**
- **List + detail**: a 320 list and the pane it opens. The pane's 48 head has the item's name (edited in place), one line about it, and its main actions; the rest are behind ⋮ and a right-click menu.
- **Forms**: a 152 label column, then the control with its words right beside it. Radio rows, tick boxes and day pickers in one line. Never a switch across the page from its label.
- **Inline editing** for core flows. No pop-ups for things the user does often.
- **Dialogs** only for interruptions (a confirm, a block, a pause): icon and words from the top left, reasons as a small two-column table, buttons in a strip along the bottom right. The safe way back is focused and answers Esc. A destructive action is a filled button in the error colour.
- **Charts**: an axis with round steps, values on hover, a dashed average with its number, today in bold. Seven series colours in a fixed order and grey for the rest. Hover or pick a series and the rest dims. Bar top corners 4, gap between stacked parts 2. Labels in text colours, never in the series colour.

**Pointer and keyboard**
- Hover shows what can be clicked, at once, with a subtle tint (on-surface at 5% light, 7% dark) and no ripple.
- A tooltip names every icon button and its shortcut.
- **Ctrl+K** finds pages, items and settings. **?** lists the shortcuts. ↑ ↓ move in lists, Enter opens, Esc goes back one step. Right-click menus on list items.
- PC-first choices: on a PC, default to what makes sense on a PC (e.g. "This computer" first), not the phone's order.

## Two styles: Standard and Playful

Every app ships **Standard** (the default) and may offer **Playful** as a choice in Settings › Appearance › Style, next to Light / Dark / System and the accent. Playful is an alternative skin, never an overwrite: Standard must look exactly the same with or without it. In Gatekeeper, Playful is PC-only; the phone stays Standard unless the owner asks otherwise.

### Standard

Plain Material 3, as described above: Roboto 400/500, tonal surfaces, hairlines on PC, 6/8 corners on PC, fully round buttons on phone, quiet and dense.

### Playful

Warm, flat, chunky, like a lunchbox of tiles. What makes it work:

1. **Colour families.** Each tile uses two or three tones of one colour (a container plus its on-container) and maybe one neighbouring accent. Text on a tile is a tone of that tile's colour, never plain grey.
2. **Numbers as artwork.** The key number is huge and chunky; everything else is small. That contrast is the drama.
3. **Soft, mixed shapes.** Pills, circles, scallops and flowers, sometimes nested.
4. **Completely flat.** No borders, shadows, blur or divider lines. Blocks of colour separate things.
5. **Tiles of different sizes**, packed with small gaps, each saying one thing.
6. **One playful touch per tile at most**: a wavy average line, a slowly turning scalloped badge, a flower. Never several in one tile.

Tokens (PC):
- Display font **Bricolage Grotesque** (variable, weight 200-800, width 75-100%, `font-display: block`), for numbers, titles, nav and button labels. Body text stays Roboto when density matters.
- Tile corner 28; tile inside a tile 18; gap between tiles 10. Buttons, fields, segments, nav items and selected rows: fully round pills.
- Frame = surface-container, tile = surface-container-lowest, chip = surface-container (dark: frame surface-container-lowest, tile surface-container, chip surface-container-highest). Hairlines transparent.
- Page title 800 30/36, width 85%, tracking -0.025em. Tile title 700 18/24, width 90%. Pane title 700 22/28.
- Hero number 800 84px/0.9, width 75%, tracking -0.04em. Fact tile value 800 22/26, width 80%. Labels 600 12-14.
- Nav items 44 tall pills, active = filled primary with on-primary text and a filled icon. Segmented controls 36 tall pills on the tile colour, selected = primary.
- List rows 36 tall pills, 600 14/20, selected = primary-container.
- The hero tile is primary-container; one other tile may be tertiary-container or secondary-container. Only the headline fact is tinted; the rest sit on the chip tone.
- Dialogs and small windows: one sheet, a scalloped badge with the icon, a big title, reasons in one tinted tile, pill buttons.
- Tiles enter with a small pop (520 ms, emphasized-decelerate, staggered 60 ms), once per page load. Decorative shapes may turn slowly (60-90 s per turn) and stop under reduced motion.
- Rewards can shape the decoration: e.g. a background shape that gains petals and strength with each earned star, only turning at the top levels.

**Keep it compact.** Harshy liked the Playful look but not the roomy widget density. Aim for Standard's information density with Playful's shapes and colour: one short summary strip instead of three tall tiles, 30-36 px list rows, Roboto for ordinary text, the display font for numbers and titles. If a tile is mostly empty, shrink it or give it more to say.

## Alignment and spacing rules (learned the hard way)

- **One grid per block.** When a strip has columns, give every column the same rows (same heights and gaps) so each row reads straight across.
- **One edge per column.** A column starts every row at the same left edge (or ends every row at the same right edge). Don't mix left- and right-aligned groups in one cell. When things wrap, they wrap from the same edge.
- **Equal padding.** Inside a coloured block, top and bottom padding equal the left padding, measured to the letters.
- **Clickable vs read-only.** Filters you can click are chips with backgrounds. Read-only facts are plain text with an icon. Don't use two kinds of chip for two kinds of fact.
- **Say things once.** Don't show the same fact twice (e.g. a number and stars for the same score).
- **Leave room to grow.** Lay out for the maximum real case (all seven ratings, the longest name), not the sample data.
- Long values wrap inside their tile or shorten; they never touch or cross the edge.

## Review checklist

Run this on every screen, phone and PC, before calling it done. Report the screenshots.

- [ ] PC screen is a real desktop layout (sidebar, title bar, panes, inline editing, 32 px controls, 13 px text), not a stretched phone layout.
- [ ] Phone screen is a real phone layout (edge-to-edge bars, 4-item bottom nav, bottom sheets, anchored menus, 48 px targets).
- [ ] No Save button; changes auto-save. New things open ready to use.
- [ ] Nothing moves when data loads; messages don't push controls.
- [ ] No huge titles; one hero number at most.
- [ ] Colour only means selection or meaning; text never uses data colours.
- [ ] Every block has one alignment grid; rows line up across columns; gaps and padding are even.
- [ ] No wasted space; nothing spills out of its box.
- [ ] Active nav item has a filled icon; icon buttons have tooltips and labels.
- [ ] Keyboard (PC): Tab order, Esc, Enter, arrows, Ctrl+K. Focus visible.
- [ ] Light and dark in at least two accents (one warm, one cool); AA contrast.
- [ ] Reduced motion respected; animations follow the frequency rule.
- [ ] Words are plain and short; errors give the next step; no owner data in examples.
- [ ] If Playful exists: Standard is pixel-identical with Playful off, and Playful is still compact.

If something can't be checked in the sandbox (a real phone, a real Windows window, a real browser extension), say so and list exactly what Harshy must check on the device.
