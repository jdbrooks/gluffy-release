# Import and native-file compatibility

Gluffy opens and downloads **version-2 `.gluffy` files**. Gliffy is an import format, not the native save format. A `.gluffy` download is not intended for reopening in Gliffy or another source application. Older native files, clipboard payloads and workspace backups are not migrated. See the [native format](GLUFFY_FORMAT.md).

Three properties must be checked separately:

- **Import-data preservation:** untouched source fields survive translation, edits elsewhere and native save/reopen.
- **Visual fidelity:** the displayed shapes, resources, text and connector geometry resemble a source rendering.
- **Native save/reopen:** Gluffy can save a document and reopen its editable records in Gluffy.

Success in one area does not establish the others.

## Preservation and supported projections

Gliffy JSON is translated at the import boundary into native structural identifiers. Complete document, object and resource records remain the source of truth; visible projections are not used to reconstruct the document. Unknown fields and opaque metadata are retained. The translation is reversible for import-preservation diagnostics, but the editor does not provide `.gliffy` export.

Common shapes, text, lines, known basic/flowchart/network stencil identifiers, supported groups and embedded raster images have editable projections. Other objects can remain read-only or appear as placeholders while retaining their records. Imported network symbols use independently authored generic artwork rather than proprietary Gliffy graphics. See [schema coverage](NATIVE_SCHEMA.md) and [assets](ASSETS.md).

Saving changes JSON whitespace. Explicit edits change their intended fields and necessary dependent geometry. Rich-text editing can normalize a supported safe HTML subset. Locked, unsupported or ambiguous dependencies can block an edit rather than leave broken references.

Native files accept version 2 only and reject unfamiliar envelope fields. Duplicate JSON keys or object IDs, precision-losing numbers, invalid document/layer structures, cycles and excessive data are refused. Limits include a 25 MB native file, 50,000 object records and 100 document JSON nesting levels; the native envelope allows one additional level. Invalid input is rejected before replacing the active document.

## Visual and editing limits

- Generic symbols can differ from source artwork. Unknown stencils, complex curves, fonts and text layout need comparison with a reference rendering.
- SVG rendering accepts a bounded geometric subset. Scripts, active markup and external resources are not executed or fetched. Complex transforms and resource offsets can differ visually.
- Group transforms that would introduce shear are refused. Groups used as connector endpoints must be detached before ungrouping; locked or unsupported dependencies can prevent changes.
- Imported connector-label anchors are interpreted conservatively. Unrecognized labels can overlap at a midpoint while their original fields remain preserved.
- Imported notes, action metadata and Gliffy `linkMap` records stay inert. Supported safe rich-text web links can be opened explicitly, but interaction and link/note authoring are unavailable.
- Other import formats have [conversion profiles](FORMATS.md). True legacy XML-only GXML is unsupported.
- SVG/raster export and print use the current visible projection, including placeholders. Structural preservation does not imply identical output pixels or source-application behavior.

## Check a representative import

Keep the source file and a reference PNG/SVG privately. Import the source into Gluffy, compare the rendering, make a targeted edit, download a `.gluffy` copy and reopen it in Gluffy. Check appearance, editability and untouched data separately.

The local diagnostic can compare inverse-translated import records before and after native save/reopen:

```sh
npm run check:samples -- /path/to/private/exports private-fixtures/import-check
```

It checks supported structural operations, not visual fidelity or reopening in the source application. Its anonymized report omits labels and filenames, but generated `.gluffy` copies contain the original private data. Keep the output directory ignored and do not publish those copies.

Use `fixtures/acceptance.gluffy` for synthetic native drawing, resource, text and connector checks. Use `fixtures/imports/sample.gliffy` separately for the Gliffy import path. Model and simulated-DOM tests support these workflows; real-browser rendering, raster/print output, input behavior and cross-browser differences still need representative checks. See [verification guidance](VERIFICATION.md).
