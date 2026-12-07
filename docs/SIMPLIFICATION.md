# A simpler drawing workspace

Gluffy is a local diagram editor focused on everyday drawing. The simplified workspace keeps drawing, text, connectors, safe imports and useful precise editing while removing permanent duplicate controls.

## Implemented layout

- **No Properties sidebar.** Selection reveals Appearance, Text and Advanced in the top editing toolbar. Line, Mind map and Edit data appear only for matching editable objects. Lock/Unlock stays prominent. Locked or unsupported objects show preservation feedback.
- **Advanced on demand.** Exact coordinates, dimensions, rotation, aspect ratio, opacity, corners, shadow, gradient, text placement and line radius/hops remain available behind Advanced. Common fill, border and text formatting stay in the simpler panels.
- **View owns drawing options.** Grid, Snap to grid and Drawing guides are checked controls in View. Layers opens a dialog rather than occupying canvas width.
- **Small initial palette.** Common starts with seven blank basic shapes followed by eight general diagram presets. Search covers every library. All libraries and named categories remain available in the library picker, along with custom-library management. This changes presentation, not stored shapes.
- **File owns document operations.** Open, import, local documents, revisions, export, print and page settings remain available from File. File → Save .gluffy and Ctrl/⌘ S download the native document. The application Insert menu collects templates, images, tables, swimlanes and charts; Edit contains Copy/Paste style. Neither occupies the drawing toolbar.
- **Arrange stays in Arrange.** Grouping, order, alignment and distribution remain in the menu, context menu and existing shortcuts rather than a duplicate formatting section.
- **Themes stays in its menu.** Both selection and diagram scopes retain their existing undo and read-only safeguards.
- **Specialist editing is contextual.** Tables, charts and swimlanes expose Edit data when selected. Mind maps and connector labels retain their dedicated tools and shortcuts.

## Removed authoring, preserved data

Interact mode, Interactive Actions, layer-action authoring, Links & Actions and popup-note/link authoring are removed. Imported action/note/link metadata remains opaque and preserved, but is not executed. A single linked object can expose **Open link** in its context menu, including locked and unsupported objects. Only safe HTTP(S) links from supported existing metadata or imported text anchors can be opened, and only after that explicit action. Unknown native link maps are not interpreted.

Layers retain visibility, lock, ordering, duplication, deletion, active-layer and move-selection controls. Removal of layer-action authoring does not flatten diagrams or remove hidden/locked content. `.gliffy` import remains supported. Structural preservation is not a claim of native Gliffy visual or application round-trip compatibility.

## Editing and accessibility

Mixed object labels are read-only in Text. Replacing them requires the separate **Replace selected labels…** confirmation; the model rejects implicit batch text writes. Single-object label editing and inline selected-word formatting retain separate scopes.

Disclosures use native form controls, Tab navigation and Escape dismissal. Unmodified toolbar and palette keys do not move or delete canvas shapes. Valid pending formatting applies to the original selection before outside selection changes; invalid drafts block dependent actions and remain available for correction. Escape discards uncommitted drafts. Layers is modal: close it before changing the canvas selection.

See [the control inventory and verification boundaries](CONTEXTUAL_TOOLBAR.md) and [safe imported links](LAYER_LINKS.md).
