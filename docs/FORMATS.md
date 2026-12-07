# Local diagram imports

Gluffy reads local files without an account or network service. The native download/open format is versioned `.gluffy` JSON. Its document payload retains the complete raw data, including imported data translated reversibly at structural identifier fields; projections are never used to rebuild the document. Imports from other formats are conversions into editable Gluffy objects, with warnings and the complete original source retained in the saved JSON. Conversion is not a promise of identical appearance or acceptance by the originating application.

## Supported inputs

| Input | Implemented behavior | Important limits |
| --- | --- | --- |
| `.gluffy` | Open a versioned Gluffy document, including its complete raw payload. | Reads and saves version 2 only, with app-specific structural IDs. Unsupported versions or unknown envelope fields are refused, not silently discarded. See [native format](GLUFFY_FORMAT.md). |
| `.gliffy`, `.gon`, `.json` | Import Gliffy JSON and preserve unknown fields, resources, object records and document metadata. | Unsupported native stencils remain read-only. Numeric, nesting and size safety checks can refuse a document that cannot safely survive JSON save. Saving produces `.gluffy`, not `.gliffy`. Gliffy application interoperability is not implied. Native `.gluffy` JSON content is also recognized in `.json` copies. |
| `.gxml` | Gliffy or current native Gluffy JSON content, or Gliffy JSON inside an XML text/CDATA wrapper, can be read. The complete XML wrapper is retained for XML input. | **Legacy XML-only GXML is unsupported.** No representative legacy schema/sample has been verified. The importer refuses it with an actionable message instead of producing an empty diagram. |
| `.drawio`, `.xml` | `mxGraphModel` directly or pages in `mxfile`; uncompressed, escaped XML, and Base64/raw-DEFLATE/URI-encoded page content. | No custom stencil execution or external image loading. An arbitrary `.xml` file is not necessarily a drawing. |
| `.vdx` | Visio XML documents with pages, cached shape geometry, basic master/style inheritance and connectors. | Formulas and complex masters are not evaluated. This is a conversion subset. |
| `.vsdx` | Stored/DEFLATE ZIP packages, page/master relationships, cached XML shape geometry, text and connectors. | ZIP64, encryption and other compression methods are refused. Media, embedded objects, theme resolution and complex geometry are not imported as active content. |

The file picker may advertise accepted extensions, but that does not imply complete coverage of every vendor version or feature in those formats. The GXML metadata explicitly describes its fidelity as `wrapper-only`.

## Converted objects

Draw.io conversion supports rectangles, ellipses, diamonds and plain text; labels and `UserObject`/`object` wrappers; translated groups and container records; layer names, visibility and locks; positions, dimensions and rotations; basic fill/line/font styles; endpoint references, relative ports, explicit bends, arrows and orthogonal edge paths. Unknown specialised stencils become read-only placeholders. HTML labels become plain text. Imported image URLs are never fetched. Curved edges use an approximation and produce a warning. Rotated/nested group transforms, relative edge-label positioning, custom shapes, detailed swimlane layout, all arrow variants, themes and advanced style semantics require visual verification. Edges retain world-space geometry and endpoint constraints; they are not reparented into draw.io groups.

Visio conversion supports page dimensions, inch-to-pixel conversion at 96 pixels per inch, the inverted Y axis, rectangles/ellipses/decision diamonds, labels, basic fill/line styling, first character/paragraph style, translated nested groups, simple one-dimensional lines, endpoint attachment IDs, first layer membership, layer visibility/locks and cached master values. Numeric values are used; ShapeSheet formulas are not evaluated. Unsupported path operators and foreign objects become read-only placeholders. Visio indexed colors 0–7 are recognised; other indexed/theme colors need inspection. Rich text runs are flattened. Rotated group transforms, glue behavior, custom connection points, arbitrary paths, master transforms and multi-layer membership are incomplete. Source XML/package bytes preserve these details even when the editable projection cannot represent them.

For every conversion, keep the original file and inspect the drawing before relying on its appearance. A successful local JSON save/reopen verifies Gluffy's structural consistency; it does not verify visual fidelity or round-trip behavior in Gliffy, Visio or draw.io. Gluffy does not export changes back to `.gliffy` or these XML/ZIP formats. Use `.gluffy` to keep editing or an image/PDF export to share.

## API and original-source retention

`src/formats.js` exports:

```js
await importDiagram(file); // File-like {name, size, arrayBuffer()}
await importText(text, { format, fileName });
// => { doc, warnings: string[], format, pages?: [{ name, doc }] }

supportedFormats; // {id, label, extensions, fidelity}[]
```

`doc` is the first converted page. `pages` provides independent editable page documents, each retaining the complete original input. Warnings from every page are combined. UI callers must display warnings and offer page selection; opening the first page alone does not import other pages into that canvas.

Converted documents normally retain the source under `doc.metadata.gluffyImport`, with `format`, `fileName`, `encoding`, `source` and `converted`. XML uses UTF-8 text. VSDX uses Base64 package bytes. If that field already exists or metadata is not an object, the importer uses the first unused top-level `gluffyImport` key with appended underscores, preserving existing data. Gliffy JSON imports add no conversion metadata. Source retention increases saved file size; conversion fails if the resulting document exceeds the save limit. The `.gluffy` wrapper also counts toward the 25 MB file limit.

## Input safety

- Files and expanded ZIP contents are bounded to 25 MB. Native save size is checked after conversion, including retained originals.
- XML is parsed into plain records; it is never inserted into the DOM. DTDs, entity declarations, unknown entities, duplicate attributes, mismatched tags, excessive depth and excessive element counts are refused. Only predefined/numeric entities are decoded. No external resource or relationship is fetched.
- ZIP central-directory entries are bounded to 2,000, paths are checked, local/directory names and compression flags must agree, and every extracted part is checked against its declared size and CRC32. Extraction stays in memory; no package path is written to disk.
- Draw.io parent cycles and excessive nesting are refused. Duplicate source IDs are refused. Unsupported graphics remain recognisable placeholders with original source retained.
- HTML is reduced to plain text and safe native labels. Unknown styles, package parts and resources remain inert source data.

These bounds are practical local-import safeguards, not a complete parser certification. Legacy encodings other than UTF-8, ZIP64 packages and malformed files may need export to a supported UTF-8/native JSON form.

## Verification and references

`tests/formats.test.js` uses synthetic public-format examples authored for this repository. It covers native unknown-data preservation, GXML wrappers/rejection, XML safety, draw.io basic styles/ports/groups/compressed pages, Visio cached geometry/masters/layers/text/connections, native JSON reopen, ZIP corruption/encryption/traversal/expansion limits and explicit unsupported-file errors. The tests do not contain private/customer diagrams or vendor stencil assets.

Cross-application verification of these converters has not been completed. Legacy GXML and real application acceptance remain open validation tasks. The following primary references informed the adapters:

- [draw.io diagram generation and XML model](https://www.drawio.com/docs/reference/diagram-generation/)
- [Microsoft: introduction to the Visio VSDX file format](https://learn.microsoft.com/en-us/office/client-developer/visio/introduction-to-the-visio-file-formatvsdx)
