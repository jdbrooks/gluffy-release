# Local custom shape libraries

## Create and reuse

1. Open **Custom libraries** in the left Shapes palette.
2. Choose **New library**, enter a name, and **Add images** from your computer.
3. Rename each asset or adjust its default width/height. Upload dimensions are scaled down to a maximum of 240 × 160 while preserving aspect ratio.
4. **Save library**, then close the manager. The library appears in the category selector and search. Click an asset to insert at the view centre or drag it onto the canvas.

Inserted objects support the existing image editing workflow, including movement, resizing, rotation, clipboard and undo/redo. Each insertion embeds a separate local image copy. Renaming, editing or trashing a library cannot alter artwork already placed in documents.

## Edit, recover and transfer

- **Edit** changes a library name, asset names/default sizes or its contents. Changes remain a draft until Save. Cancel/Close/Escape asks before discarding a changed draft.
- **Trash** hides a library from the palette. Enable **Show trash** and choose **Restore** to recover it. Existing document copies remain unchanged.
- **Export** downloads a saved `.gluffy-library.json` file. **Export draft** downloads valid unsaved edits, including when browser storage is full. Keep important library exports outside browser storage.
- **Import library** validates the whole file and creates new library and asset identities. Existing libraries are not overwritten, even when importing the same file twice.
- Concurrent edits from another tab are refused rather than silently overwritten. Export your local draft if needed, cancel it, then reopen Edit to use the refreshed saved record.
- Ctrl/⌘ S saves an open library draft. Diagram editing shortcuts do not act through the modal dialog.

## Storage and privacy

Libraries stay in a separate IndexedDB database in the current browser profile. No files, names or image content are uploaded, and imported URLs are not fetched. Clearing site data or losing the browser profile can remove libraries. Anyone who can use that browser profile may be able to read them.

Document workspace backups do **not** include custom libraries. Export each custom library separately. Downloaded diagrams already contain the artwork they use and do not require a library to be installed on the receiving computer.

If IndexedDB is absent, the manager clearly labels libraries as session-only. If IndexedDB exists but is blocked, unavailable or full, saving reports the error and keeps the editable draft; use Export draft. A stored library is only announced after the transaction commits.

## Supported data and bounds

- PNG, JPEG, GIF, WebP and safe geometric SVG. File content is inspected rather than trusting extensions or MIME labels.
- Up to 50 assets per library; 8 MiB per image; 24 MiB per serialized library; at most 16 MiB of source files per upload batch.
- Intrinsic image dimensions are bounded to 20,000 pixels on either axis and 40 million pixels. Asset display sizes must be between 1 and 20,000.
- SVG is parsed with an allowlist of simple geometry/text and safe attributes. Scripts, event handlers, foreign markup, styles, references, external resources and unsafe namespaces are refused. Use a raster file for complex artwork. Imported canonical SVG is revalidated before storage and insertion.
- Library and asset names are plain text, up to 120 characters. Unknown JSON properties are discarded. Imported JSON cannot request network access or supply executable markup.
- GIF/WebP animation may display in the editor, while raster export captures the browser's current rendered frame. Exact animation/export fidelity is not certified.

This is a Gluffy-local library format. Cloud sharing, per-user permissions, specialist vendor artwork and third-party stencil/library interchange are not implemented by this change.
