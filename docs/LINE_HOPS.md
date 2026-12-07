# Connector line hops

Select an editable connector and choose **Connection → Line hops → Arc**. The default is **None**. The front connector bridges straight legs of lines behind it, respecting layer and object paint order. Bringing a line forward/backward, moving geometry, or hiding a layer recomputes the display.

This is a Gluffy visual option, stored only in `gluffyConnector.lineHop` (`none` or `arc`). Imported Gliffy hop fields are preserved without interpretation or overwriting; their visual import fidelity remains unverified.

## Preservation and display

- No native control points, constraints, manual/automatic routing state, interpolation, corner radii, arrow settings or unknown fields are changed by enabling a hop or rendering it. The option is saved with the document and supports undo/redo.
- Straight and right-angle routes can hop, including rotated legs and the straight portions of rounded routes. Curved interpolation, rounded corner arcs, self-intersections, endpoint joins and collinear overlaps are excluded. Switching to a curved route keeps the choice but temporarily suppresses it.
- Bridges have a 6–24-unit radius based on both stroke widths and the crossing angle. A short render-only gap in the under-line separates it from the arc. No page-colored paint or raster mask is used, so transparent SVG/PNG exports remain transparent. SVG start/end markers remain at the original endpoints; no midpoint arrowheads are added. Dashed under-lines restart their dash phase after a gap.
- The original continuous route remains a hit target and bend handles follow native points. An additional hit path follows the displayed bridge. Locked lines retain saved visuals but cannot be edited.
- Hidden lines, zero opacity/width, named transparent colors and supported zero-alpha RGB/HSL/hex forms do not create hops. Visible locked lines still participate. Selection export recomputes only among the included objects, avoiding bridges over lines left out of the export.
- Canvas, SVG, raster export and printing share the same display paths. This is a visual crossing indicator, not a change to the route planner or a guarantee of collision-free diagrams. Shapes, labels, curved paths and corner arcs are not clearance obstacles for a bridge.

## Deliberate limits

Crossings below a 30-degree angle, thick strokes requiring a radius above 24, insufficient endpoint/arrow/corner clearance, and crowded neighboring legs are left ordinary. Coincident crossings can share one bridge. Closely spaced distinct crossings are left unchanged rather than drawing overlapping bridges. Crossings near an existing bridge/gap are also skipped.

A scene allows up to 2,048 participating input lines, 512 points per eligible line, 4,096 straight legs, 250,000 geometry checks and 512 bridges. Oversized individual lines are excluded. Exhausting a scene budget discards all hop adjustments for that render, retaining ordinary paths and all saved data. The budget does not cap the editor's existing projection/render costs or guarantee a frame rate.

## Verification

`tests/line-hops.test.js` covers option validation/preservation, unknown fields, lock guards, path ordering, rotated legs, rounded corners, gaps, dense/coincident crossings, transparent colors, arrow clearance, finite coordinates, bounds and deterministic generated scenes. Existing corner/curve tests protect the shared path representation. Editor DOM tests exercise no-op inspector events, undo/redo, reopening, layer/order visibility, route changes, transparent styles, hit-path wiring and selection/full SVG export.

`fixtures/connector-hops.gluffy` is synthetic and contains simple, rounded, thick and crowded cases. Open it, select the pink line, toggle Arc/None, test undo/redo, change stacking, save/reopen, and export both diagram and selection with a transparent background. The under-line should visibly separate at the bridge; the thick arc must be clickable. Gliffy hop import fidelity is a separate acceptance gate.

Module and DOM checks are separate from browser interaction, raster/print output and visual import fidelity. See [verification](VERIFICATION.md) for the remaining acceptance work.
