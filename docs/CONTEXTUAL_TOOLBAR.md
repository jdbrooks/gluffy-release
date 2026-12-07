# Contextual formatting without a Properties sidebar

The toolbar has one fixed-height primary row above the canvas. Select and Hand come first, followed by Arrange, Lock, Duplicate and Delete, then creation/history tools. Connector and arrow formatting comes before Fill and Border, immediately followed by the shared font strip. Selection never adds a row or shifts the canvas. On narrow windows, the labelled overflow arrow reveals the remaining controls; native Tab focus also brings controls into view. The Insert menu is in the application menubar, and Copy/Paste style are in Edit. Panels overlay the canvas, clamp to the viewport and scroll vertically. Native controls retain normal Tab navigation; the container is not an ARIA toolbar with an incomplete arrow-key model.

## Control inventory

| Entry | Controls |
| --- | --- |
| Fill / Border | Preview swatches and a shared 48-colour preset palette; single connectors call Border “Line colour” |
| Appearance | Border width/dash for shapes or multiple selections |
| Basic text | Font size and bold/italic/underline directly on the contextual row |
| Style | Copy / Paste style, with Paste unavailable until a style has been copied |
| Arrange | Align (2+), distribute (3+), group/ungroup, order, match width/height/size, fit shape to text; unavailable commands explain their requirements |
| Insert menu | Image, table, horizontal/vertical swimlanes, bar/pie chart and templates |
| Connector quick controls | Thickness with 1/2/3/4/6/8 px presets and custom numeric entry, independent Start/End arrow pickers, and Solid/Dashed/Dotted/Dash-dot line style |
| Text | Single-object label, explicit confirmed batch-label replacement, and linked-line label adding and editing |
| Text alignment | Compact icon menu for horizontal label alignment, with keyboard navigation and a current-value preview |
| Advanced | Exact X/Y, width/height, rotation, aspect ratio, opacity, corners, shadow, gradient, vertical alignment, text placement; line corner radius and hops when applicable |
| Route / Swap ends | Selected connector route, or swap endpoint appearance without reversing geometry, attachments or labels |
| Context menu | Add child and Add sibling for supported top-level mindmap nodes; unavailable siblings are disabled |
| Context menu | Table cells, chart data or swimlane titles when a matching single editable object is selected |
| Lock / Unlock, Duplicate, Delete | Selection actions, including unlocking a selected locked object |
| View → Layers | Visibility, lock, ordering, duplication, deletion, active-layer and move-selection management in an on-demand dialog |
| View | Checked Grid, Snap to grid and Drawing guides controls; zoom options |
| Shape library picker | Common default, All libraries, named categories and custom-library manager; search covers all libraries |

Selecting one editable connector shows Thickness, Start, End and Style directly on the toolbar. Thickness previews the current width. Start and End use stable directional arrow icons to identify their controls, even when the current value is None; their tooltips, accessible names and checked menu choices report the actual endpoint style. Opening Start, End, Style or Route displays visual choices immediately, without a second select menu. New connection routes also use direct previews. Arrow choices are None, Triangle, Open, Diamond, Circle, Crow’s foot and Bar. Accessible names, tooltips and selected checks identify each option; arrow keys, Home/End and Escape navigate the choices. Existing imported variants/patterns are identified as preserved instead of silently replaced. Width and dash fields move from Appearance to these controls, so there is only one control for each property. Shapes and multiple selections use those same fixed-width Thickness and Style positions, with unavailable endpoint controls dimmed.

Arrange, Group/Ungroup, Duplicate and Delete also stay in existing menus, context menus and shortcuts. Match size uses the first selected object and preserves centres; incompatible aspect locks or unsupported descendants reject the complete operation. Fit uses safe parsed rich text, preserves centres and explicit line breaks, and excludes lines, images, groups and data containers. Specialist editing also remains in context menus. The inline text toolbar formats selected words and individual connector labels; whole-object formatting has a different scope.

Links & Actions, popup-note/link authoring and Interact are intentionally removed. Existing safe imported HTTP(S) links can be opened explicitly from the object context menu. Imported action, link and note data remains preserved and inert. See [the simplified workspace](SIMPLIFICATION.md).

The New connection route picker only sets creation mode. The contextual Route picker only edits the selected line. Both use the same Right-angle, Straight, Rounded and Curved definitions. Right-angle explicitly sets sharp corners; Rounded restores a positive radius or uses 16. Merely opening either picker does not normalize imported values.

Choose Text (T), then click to place standalone text or press Enter to place it at the viewport centre. Type and press Ctrl/⌘ Enter, click outside, or switch tools to finish. Escape or empty completion cancels new text and restores prior redo history. Creation and its initial text are one undo step. T only acts from canvas/object focus, never while typing in controls.

## Interaction and preservation

- Native disclosure summaries work with mouse, touch and keyboard. Escape closes a panel and returns focus to its summary, discarding an uncommitted field. Already applied changes remain undoable.
- Outside selection commits valid pending fields to the original selection. Invalid drafts remain available and block dependent outside actions/save. Restoring a field's original value is a clean no-op.
- Unmodified toolbar/palette arrow, delete and letter keys do not edit the canvas. Native inputs retain keyboard behavior; deliberate Ctrl/Meta application commands retain their documented scope.
- Mixed styles display Mixed or indeterminate. Viewing writes nothing. Changing one style applies only that property. Mixed or grouped label text requires the explicit replacement dialog, backed by the model's batch-text guard.
- Unsupported and locked selections do not expose editable formatting. Unknown imported fields and unsupported objects remain in the original raw model; no migration, flattening or reconstruction is introduced.
- Layers is modal: close it before selecting different canvas objects. It no longer stays beside the canvas.

## Verification boundaries

Automated coverage includes imported precision/unknown fields, geometry and rotation, mixed and grouped labels, line options/labels, mind maps, safe imported links, custom libraries, pending/invalid fields, keyboard scope, undo/reopen, focus restoration and palette/View changes. See [verification](VERIFICATION.md) for test commands and browser acceptance limits.

DOM simulation is not native-browser validation. On 2026-11-05, Chromium checks on PR #41 head `1331895` verified the single 44 px row at 1180, 800 and 540 px viewport widths, stable canvas position across empty/connector/text states, accessible overflow and unclipped disclosure panels. Direct free text, connector labels, selected-word bold/size, Alt+F10, Escape cancellation, completion and undo/redo were exercised with synthetic content. No customer diagrams are committed.

## Direct canvas text editing

Text entry uses a transparent contenteditable overlay aligned with the label, with only a thin focus outline. The edited SVG label is hidden until editing finishes, while the shape, connector and sibling labels remain visible. Font, size, colour and emphasis stay docked in the primary row instead of floating over the diagram. Alt+F10 focuses those controls. Click-away or Ctrl/⌘ Enter commits; Escape cancels. Native rich text, unknown imported fields and one-step undo are preserved. Zoom and rotation are applied once to the editor, including imported font sizes.


## Text backgrounds

The compact A swatch appears with selected-object text controls and during direct canvas text editing. Its single popover places Background colour and Text colour preset grids side by side, with an explicit **No Fill** button. There are no hex fields, wheel, sliders or custom-colour controls. The text grid applies to selected words during editing; the background always applies to the whole label. The grids stack on narrow windows. Text backgrounds belong to whole labels, independently of shape fill or selected-word font colour. Selecting a connector applies a background to all its labels; editing one label applies it only there. Mixed backgrounds are indicated instead of silently choosing one.

Backgrounds are stored on native Text records as additive `gluffy.style.textBackground` metadata. Existing labels have no fill by default. Background-only changes preserve imported text markup and unknown fields. Canvas, SVG/raster export and print use the same label rectangles. Undo, cancel, native save/reopen and copy/duplicate retain the chosen state.

### One contextual Route control

The Route menu edits the selected editable connector. With no single connector selected it sets the route for new lines without activating a drawing tool or changing the document/undo history. Drawing modes continue to edit new-line defaults even when an older selection remains; locked selected connectors cannot be changed. The menu label, hint and accessible name identify its current scope. The separate creation-route dropdown has been removed. Connector activation preserves a chosen curved or rounded route; the dedicated Straight line tool still requests a straight line.
