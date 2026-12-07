# Native active model and local storage

## Implemented stage

Gluffy now uses its native-v2 identifiers throughout active editing, rendering inputs, undo/redo snapshots, duplication, built-in templates, image/library insertion, conversions from other formats and local persistence. Native open/save does not decode identifiers back into a source-product namespace or escape them a second time.

- `document.js`: native constructors, validation, projections and edits.
- `document-json.js`: shared duplicate-key, exact-number, depth, object-count and byte-limit protections.
- `native-file.js`: native-v2 file reader/writer; obsolete native-v1 envelopes are rejected.
- `gliffy.js` and the legacy translation functions in `native-identifiers.js`: import compatibility only. Diagnostic inverse conversion proves source preservation; it is not an application export command.
- `workspace.js`: current native envelope records, automatic working copies and immutable saved revisions.

This is a native-first identifier/API and persistence migration, **not a redesign of every inherited field layout**. Native v2 deliberately retains complete `stage`, `graphic`, `children`, resource, constraint and arrow-enum structures. Those are the stable native-v2 contract; changing their meaning later requires a versioned migration. Imported document-level version metadata stays unchanged; newly created native documents use version `"1"` inside the version-2 envelope.

## Preservation contract

Import translates the root content type and recursive structural `uid`/shape `tid` fields reversibly. Unknown native-looking identifiers are escaped once. Complete imported records, original text, notes, unknown fields, unsupported objects and embedded resource bytes remain intact. Tests convert native records back to their import representation and compare all fields. No renderer projection becomes the document source of truth.

Unsupported descendants, unknown dependency references and locked objects keep existing edit guards. HTML, SVG, URLs and imported ownership markers remain untrusted. Native identifiers do not grant rendering or execution privileges.

## Local storage

The active native database remains `gluffy-workspace-native-v1`. The library presents one row per document identity using the latest working copy when present. Saved snapshots are listed inside that row's Details. Current native records are not rewritten or deleted merely by opening the library, and records previously marked removed remain clearly labeled and accessible.

The old workspace migration module, reconciliation ledger handling, folder/trash APIs and version-1 backup restore have been removed. Older databases remain untouched but are not imported. Cross-release workspace compatibility is not guaranteed. `.gliffy` import remains an explicit separate product feature.

Save and restore operations write document, working-copy and revision changes atomically. Restoring checkpoints differing working contents before replacing them. Current native backups preserve all three record sets and validate completely before import.

## Verification

Model tests assert native active state and complete import preservation. Workspace tests cover single-list behavior, revision association, idempotent saves, reversible restore, current-format backup validation and real IndexedDB-compatible transaction abort/quota behavior through fake-indexeddb. Editor DOM tests cover row details and asynchronous navigation. Browser acceptance is recorded separately in [verification](VERIFICATION.md).
