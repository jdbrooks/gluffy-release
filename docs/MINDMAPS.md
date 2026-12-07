# Mindmap editing

Start with the Mind map template or insert a Central idea, Topic or Supporting idea from the Mind map library. Select one top-level node, then open the right-click context menu and choose **Add child** or **Add sibling** (also available with Shift+F10). The new topic is selected and focused. Press Enter to edit its label.

## Keyboard contract

With the canvas or the selected node focused:

- **Ctrl/⌘ + arrow:** add a child in that direction.
- **Ctrl/⌘ + Shift + arrow:** add a sibling in that direction, connected to the same parent.
- **Alt + arrow:** select the nearest parent, child or sibling in that direction. It never moves a shape.
- **Enter:** edit text. **Tab:** move keyboard focus normally. **Plain arrows:** nudge the selection, with Shift for ten-unit steps.

The new combinations do not run in text inputs, inline editing, dialogs, connector mode or interaction preview. They require a single selected mindmap node and do not act on a different unselected node that merely has keyboard focus. A held creation shortcut does not repeatedly insert nodes. Buttons provide an alternative when an operating system reserves a key combination.

## Diagram behavior

- A branch consists of a native rectangle topic and a native connector from parent to child. The existing `gluffy.shapeId` identifies the topic; no separate parent-ID metadata is introduced.
- The existing Mind map template works without migration. Normal connector start/end constraints define the hierarchy, including after native save/reopen or copying a connected subtree.
- Siblings share the selected topic's parent. A root cannot have a sibling; add a child instead. Supporting-idea siblings retain their type.
- New nodes inherit a bounded set of appearance and typography settings, not notes, links, locks or unknown metadata. Existing nodes, connectors, resource data and unknown document fields are not rewritten.
- New nodes and connectors use the parent's layer, without changing the active-layer setting. Locked, hidden, unsupported or missing parents/layers are guarded.
- Placement searches for an unoccupied space in the requested direction, accounting for rotated visible shapes. Existing nodes are not moved. This is not a whole-tree auto-layout or obstacle-avoiding connector router.
- Each insertion, including its connector, is one undoable change. Navigation changes selection/focus only. The viewport follows newly selected off-screen nodes.

## Boundaries and evidence

This workflow supports top-level **Gluffy** Central idea, Topic and Supporting idea nodes joined as a directed tree. Grouped nodes must be ungrouped first. Cycles and multiple-parent components are refused without changing the document. Unrelated malformed graphs and unknown imported objects remain preserved.

Imported mindmap identification and application-specific tree semantics are not certified. Subtree reflow/reparenting is not implemented. Existing generic native shapes/connectors remain the file representation.

Automated coverage includes four insertion directions; native JSON reopen; exact preservation of existing objects/resources/unknown fields; styles, layers, locks and hidden objects; collision handling; cycles/multiple parents; duplicate/delete; keyboard focus, modifiers, history and existing text/nudge behavior. Simulated DOM tests are not browser/visual acceptance.
