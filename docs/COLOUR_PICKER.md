# Simple colour palettes

One compact A dropdown combines **Background colour** and **Text colour** in side-by-side preset grids. It appears for selected objects and during direct canvas text editing. Both grids use the same original 48-colour palette: greys, strong colours and light/dark shades. There is no colour wheel, hex entry or More colours option.

- Text colour formats selected words during editing. With only a caret, it is disabled with a selection hint. Background colour affects the whole label, even when words are selected. On a selected connector it affects all labels; editing one connector label changes only that label.
- **No Fill** is separate from white, with an explicit transparent/slashed icon. It is available only for backgrounds. Shape fill and border/line colour offer **No colour**; page and export backgrounds offer **Transparent background**.
- Fill and border/line disclosures contain the same palette directly, without a second popup. Page and export controls use single-palette popups.
- Click a preset to apply that property immediately. The popup stays open so both text properties can be changed together. Presets are opaque. Existing off-palette and alpha colours remain unchanged on open, represented by a Current colour chip. Selecting the same colour in a different imported syntax is a no-op.
- Mixed selections stay mixed until the user makes a choice. Locked and unsupported objects retain existing read-only rules. Unrelated document properties and unknown imported fields are preserved.
- Keyboard: Tab enters each palette at one swatch; arrow keys move within its eight columns without applying a colour. Enter/Space chooses it. Home/End move within the current row. Escape closes the popup and returns focus to its trigger before the surrounding text editor or dialog is cancelled. Outside click or leaving the control also closes it.
- A checkmark and contrasting ring show selection independently of colour; swatches have descriptive names. The popup clamps to the viewport, stacks the two sections on narrow screens, and scrolls vertically without moving the canvas.
- Each selected-object choice is one undo step. Inline formatting and background changes remain in the current text-edit session and commit/cancel together. Page settings remain pending until Apply. Export settings do not change the diagram. Native save/reopen, duplication, copy and export retain the stored choices.

The palette uses local CSS and native buttons with no new runtime dependency, external assets, network calls or operating-system colour dialog. Existing colour parsers remain for safely previewing imported colours, not for authoring custom colours.
