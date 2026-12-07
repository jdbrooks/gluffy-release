# Automatic connector routing

New orthogonal connectors try to avoid visible diagram objects. Moving, resizing or rotating an obstacle or attached shape refreshes automatic routes. In the editor, inserting/deleting objects and changing saved layer visibility also refresh them in the same undo step. The canvas, hit path, native download and SVG/image export all use the resulting native `Line.controlPath`.

Right-click an editable connector and choose **Reroute automatically** to replace its manual bends with an automatic orthogonal route. Dragging or adding a bend makes that line manual again. Existing imported routes with more than two points stay manual unless you explicitly choose automatic routing. Opening, rendering or exporting a file does not reroute it.

## Geometry and safety

- Routing uses conservative, world-space axis-aligned bounding boxes. Rotated objects and nested children are included. Shapes, images, standalone text and bounded unsupported objects can be obstacles; embedded shape labels are covered by their owner.
- Empty supported group containers are not obstacles, but their visible children are. Existing connector eligibility still applies to group endpoints. In particular, connecting groups containing ordinary labeled shapes remains restricted by the existing descendant edit checks; this change does not claim to fix that limitation.
- Endpoint escape segments leave the selected port before the route turns. A connector may cross its own endpoint's bounding box only while exiting/entering it. Unsupported, hidden or overlapping endpoint cases may need fallback.
- The clearance around intervening objects is 12 diagram units, plus half the connector width and its corner radius. Attached endpoint boxes keep the 12-unit gap and corner-radius clearance, but omit half the stroke width because a stroke necessarily meets its own endpoint shape. This is conservative spacing, not an exact stencil, text-overflow or shadow outline. Straight/curved lines, manual bends and other connectors are not obstacles. Optional [line hops](LINE_HOPS.md) are a separate render-only crossing indicator; there is no crossing minimization.
- Hidden objects and hidden layers do not obstruct routes. Locked objects still obstruct them. Unrelated locked, manual, unsupported or malformed connectors are preserved rather than blocking a scene edit. Editing a directly attached endpoint retains existing dependency/lock checks.
- No runtime packages or network requests are used. Native constraints, arrow fields, interpolation and unknown document fields are preserved. Automatic state is additive Gluffy metadata.

## Bounded fallback

The deterministic grid search favors short paths with fewer bends inside a corridor extending 128 diagram units beyond the escaped endpoints and their inflated endpoint boxes. It allows at most 64 nearby obstacles, 8,192 grid nodes and 250,000 geometry checks per route, with a shared 1,000,000-work-unit budget per scene update that also accounts for scene preparation.

If an endpoint exit is blocked, the scene is too dense, coordinates are unsupported, a wall cannot be passed inside that corridor, or the work budget is exhausted, new/reattached lines use the finite legacy elbow route. Unrelated existing lines keep their current geometry when no new route is found. **Fallback routes can cross objects.** This is bounded best-effort avoidance, not guaranteed global routing. Move the blocking shape, adjust the ports or add manual bends where needed.

Large diagrams still incur document validation and rendering costs; the routing budget is not a frame-rate guarantee. Independent synthetic checks exposed and fixed quadratic obstacle preparation and missing-target lookup. The 10,000-obstacle/10,000-line preparation case improved from about 5.8 seconds to about 0.45 seconds in the review environment; timings are illustrative, not a performance promise.

## Verification

`tests/routing.test.js` covers blockers, deterministic multi-obstacle paths, moved/resized/rotated geometry, hidden/locked objects, nested groups, conservative endpoint escapes, manual/imported paths, malformed metadata, unknown fields, native JSON round-trip, fallback limits, scene-preparation budgets and 80 generated obstacle scenes. Editor DOM tests cover same-step undo/redo, insertion/deletion, explicit automatic rerouting, generic border-width clearance updates, preserved imported/locked lines, native reopen and shared SVG geometry.

Use `fixtures/connector-obstacles.gluffy` for browser acceptance: the upper connector should detour around the middle box; the lower manual connector should retain its deliberate crossing. Move the middle boxes, test undo/redo, then use **Reroute automatically** on the lower line. Save/reopen and compare SVG output.

These checks establish model and simulated-DOM behavior, not pixel-level browser acceptance or visual fidelity of imported routes. Those remain separate acceptance checks.
