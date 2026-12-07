# Connector labels

A connector can have several independent labels. Double-click the line where a new label should sit, type, then click the canvas or press **Ctrl/⌘ Enter** to finish. Double-click an existing label to edit it. Select a connector and open the top-toolbar **Text** menu to choose **Add line label** at the midpoint or reopen an individual label from the label list. **F2** or **Enter** on a selected line edits its first visible label. **Escape** cancels editing; an empty new label creates no object or undo step.

The Text menu's **First line label** field edits the first text child. Its font, colour and alignment controls also target that label. To format another label, open it and select its text. The contextual text toolbar supports font, size, colour, bold, italic, underline and strikethrough. **Alt+F10** moves focus into that toolbar; **Ctrl/⌘ Enter** commits one undo step. Mixed selections are explicit, and formatting leaves unselected text and sibling labels intact. Clearing an existing label preserves its empty record, ID and metadata; the Text-menu label list can reopen it.

Labels are transparent by default. While editing a label, its background control applies to that whole label rather than selected words. The selected connector's background control applies to all its labels and shows mixed values when needed. **No Fill** restores transparency.

## Move a label

Drag a label along or away from its connector without moving the line. The grab point stays under the pointer; hold **Shift** after starting to constrain horizontal or vertical movement. A completed drag is one undo step. Escape, pointer cancellation or window blur restores the prior placement. Saving, changing tools, opening a document or starting another command cancels an unfinished drag.

Tab to a label and use arrows to move it one diagram unit, or **Shift+arrow** for ten. **Enter/F2** edits that label, and keyboard movement retains focus. Locked or unsupported labels cannot be moved. A click without movement preserves the double-click editing target.

## Geometry and preservation

Labels are Text children with independent IDs. New labels store a normalized distance along the connector in `gluffyConnectorLabel.position`. Straight, orthogonal, rounded and curved routes use the same stroke geometry for placement; curves and corners use bounded numerical sampling. Line hops do not change the base-route anchor.

Moving a label stores the nearest base-route fraction plus `gluffyConnectorLabel.offset.x/y`. These offsets are canvas-unit vectors: they retain their canvas direction as the line rotates or reroutes, and the text stays horizontal. Unknown adjacent metadata is preserved. Conflicting extension data blocks movement rather than being overwritten.

Imported labels without recognized Gluffy anchors use a midpoint projection. Several such labels can overlap; their original placement fields remain untouched. This behavior does not reproduce every Gliffy label-position convention. Hidden labels and hidden label layers are excluded from rendering and export. Opening or cancelling an edit does not normalize unsupported or malformed labels.

Fit Diagram includes offset labels. Native downloads, local working copies and revisions, undo/redo, duplication and clipboard retain complete label records. SVG, raster and print use the same rendered labels and optional backgrounds.

## Checks and limits

[Model tests](../tests/connector-labels.test.js) cover placement, curves, targeted edits, locks, cancellation, rerouting and native reopen. Editor and background tests exercise the actual handlers in a simulated DOM, including independent labels, keyboard movement, formatting, undo and SVG export. These checks do not establish real-browser hit testing, typography or imported-label visual fidelity.

For a browser check, open `fixtures/connector-labels.gluffy`: add and edit labels, cancel with Escape, drag along/off the route, Tab to a label and nudge it, move an endpoint, change routing, undo/redo, save/reopen and export. Compare imported labels against a source rendering separately.
