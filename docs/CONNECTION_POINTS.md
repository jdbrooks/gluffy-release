# Connection points and line tools

Hover or select an editable shape, image or supported group. Twelve round connection handles appear just outside its perimeter: the original four side midpoints plus two additional points on each side. They remain separate from the square resize handles. Resize handles are hidden while a connection tool or gesture is active, and overlapping pointer targets at low zoom resolve to the nearest anchor. The extra ellipse and diamond points follow their outlines; other shapes use their bounding frame.

Choose Connector or Straight Line, or start dragging a connection handle. All eligible objects show twelve small **+** perimeter marks and a center point on the shape itself. Drag to any point and release to connect the exact anchors. A dashed preview follows the pointer, and a green ring and outline identify the snapped destination. The center is a fixed anchor, not automatic perimeter selection. Anchors follow movement, resizing and rotation, including supported groups.

Select an existing connector and drag either endpoint to reconnect it. The same marks appear on all eligible shapes. The original connector is dimmed while a dashed, temporary route previews the result. Drop on a mark to attach exactly there, or inside a shape to attach to its nearest point. Dropping an existing endpoint on empty canvas detaches that end, as before. Dragging an intermediate bend only edits the route and does not show attachment targets.

Unsupported, hidden and locked objects are not targets. Model validation also refuses groups with unsafe or locked descendants. Groups remain groups; existing cardinal, center and imported custom anchors keep their original meaning. Merely displaying points never edits the document or its opaque imported fields.

## Cancellation and saving

For a **new** connection, releasing away from a point, on the source, or outside the canvas cancels without creating a line. Escape, pointer cancellation, capture loss, a tool change or loss of window focus cancel a new connection or endpoint reconnection. If the document changes during the gesture, the pending connection is discarded without reverting those unrelated edits.

A successful connection or endpoint drop adds one undo step. Both previews are transient: saving or exporting during a preview retains the original connector. A second pointer cannot move, finish or cancel the captured gesture.

## Top toolbar and keyboard

- The elbow Connector button chooses right-angle connections. `C` or Ctrl/Command + `3` also selects it.
- The adjacent diagonal Straight Line button chooses straight connections. Ctrl/Command + `6` also selects it.
- The new-connection route menu provides **Straight**, **Right-angle**, **Rounded** and **Curved**. It sets the next connector’s route and enters connection mode without changing a selected line. The selected line’s contextual **Route** control offers the same choices and edits only that line.
- Click a point and then another point, or focus points and press Enter/Space, to connect without dragging. Clicking the bodies of two shapes retains automatic port selection.
- Right-click a connector and choose **Add bend point**, or Alt-double-click its path, to add a waypoint. Existing bend handles can be dragged. This is not a repeated-click orthogonal route-building tool.

## Scope and verification

The controls are original Gluffy graphics. Twelve perimeter marks, hit tolerance and preview styling are deliberate choices. Curved rendering and bounded orthogonal-routing limitations remain described in [routing](ROUTING.md).

Model and simulated-DOM tests cover expanded anchors, shape outlines, transformed coordinates, rotated groups, movement/resizing, creation and reconnection, free endpoint drops, bend editing, undo/redo, invalid targets, hover-gap traversal, multiple pointers, cancellation, unrelated edits, click/keyboard alternatives, toolbar route changes and preservation of document fields. Browser acceptance is recorded with the associated pull request; DOM simulation alone does not establish rendering or native pointer-capture behavior.

## Bend overshoots

Editing a right-angle connector removes a dead-end tail when consecutive segments run out and double back along the same line. It keeps both attachment points and real corners, including deliberate detours outside the endpoints and routes around obstacles. Existing imported geometry remains unchanged when opened or styled; the cleanup happens during a geometry edit. Bend edits remain undoable.
