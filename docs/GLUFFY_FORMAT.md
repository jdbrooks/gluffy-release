# Gluffy native document format

## Everyday workflow

- **Open .gluffy** or Ctrl/⌘ O opens the app-specific format. **Download .gluffy** or Ctrl/⌘ S downloads a native copy.
- **Import…** opens `.gliffy` and the other supported import formats. Old `.gliffy` downloads made by Gluffy remain importable. Drag and drop recognizes both native and import formats.
- Importing never overwrites the original local file. Save the imported diagram as `.gluffy` and reopen that file in Gluffy.
- SVG, PNG, JPG and print/PDF remain sharing formats. There is no source-format exporter; use native files for editing and image/PDF formats for sharing.

## Version 2 contract

The extension is `.gluffy`; downloads use `application/vnd.gluffy+json`. The UTF-8 JSON envelope is:

```json
{
  "format": "gluffy",
  "version": 2,
  "document": {
    "contentType": "application/vnd.gluffy+json",
    "version": "1",
    "stage": { "objects": [] }
  }
}
```

The abbreviated `document` above illustrates the container, not a complete newly created diagram. Native downloads use app-specific structural identifiers:

- Document `contentType`: `application/vnd.gluffy+json`.
- Object `uid`, including children: `gluffy:object/shape.basic.basic_v1.default.line`, for example.
- Shape `graphic.Shape.tid`: `gluffy:stencil/stencil.rectangle.basic_v1`, for example.

The import adapter translates only these structural locations, never every matching string. The suffixes are stable native-v2 identities. Newly created native documents have document-level version `"1"`; imported version metadata is retained unchanged. The envelope version is independent of that metadata. A malformed version-2 document containing unconverted legacy structural markers is rejected.

`src/document.js` owns the native active model and `src/document-json.js` provides bounded lossless JSON validation. The editor, shape libraries, other-format converters, undo/redo and editing operations use native identifiers directly. `src/native-file.js` reads and writes the same native-v2 records without reversing identifiers or re-encoding them. `src/gliffy.js` is an import adapter only. Complete records remain authoritative; rendering projections never replace them. See [native model and local storage](NATIVE_MODEL.md).

Unknown imported IDs beginning with `gluffy:` are encoded as `gluffy:literal/` followed by the original ID. This reserved escape prevents them from being mistaken for generated native IDs on reopen. Escapes remain encoded in native active state, preserving the exact original string and remaining stable over repeated save/open cycles. Only import-compatibility diagnostics decode them back to the original representation. Unknown imported source namespace suffixes are also translated reversibly.

Version 2 has exactly `format`, `version` and `document`. Unknown envelope fields and unsupported versions are rejected with an explanation, rather than opened and lost on resave. Future envelope features require a version bump and an explicit migration. Raw import files renamed to `.gluffy` are refused; renaming alone does not convert them. A genuine native JSON document saved with `.json` can be recognized by content.

### Preserved imported content

Native `.gluffy` readers accept version 2 only; version-1 envelopes are refused. Existing `.gliffy` diagrams use the separate Import workflow. Saving an imported diagram produces a version-2 native file. Unknown fields, unsupported objects, links, notes, original labels, imported source metadata and embedded resource bytes remain intact. The retained content is not rebuilt from visible projections.

New documents made from every built-in shape and template are tested to contain no source-product name or namespace in active state, editing snapshots, native files, copied selections and local document/working-copy/revision records. Imported documents or user-entered text can still contain such references. Removing those indiscriminately would change the user's content or destroy opaque import data. A download status message flags residual source references while preserving them unchanged. This is not a promise that arbitrary imported files contain no matching word anywhere.

## Safety and limits

The same duplicate-key, exact-number, document/object/layer identity and safe rendering protections apply. Native parsing inspects the original JSON before parsing, so wrapping cannot bypass precision or duplicate-field checks. Documents retain their existing 100 JSON nesting-level and 50,000 object limits; the envelope is allowed one additional level. The complete file, including envelope bytes, must fit the 25 MB limit. Oversized saves fail without downloading a partial file.

Unknown imported HTML, URLs, SVG and resources remain inert and subject to the existing rendering rules. A native file is not trusted merely because of its extension. Invalid files are refused before replacing the active document. A later open request supersedes an earlier pending read, and opening preserves the previous working copy in the local library.

## Local library

The library has one list. Each row opens the latest working copy and has **Details** with rename, duplicate and saved revisions. **Save revision** creates a revision when content or name changes; repeated unchanged saves do not create duplicates. **Restore** makes a new saved revision of the same document. It preserves the previous saved contents and any differing working copy as revisions, so restoring can be undone by restoring another entry.

Current native records use `gluffy-workspace-native-v1`. Saved documents, working copies and immutable revisions are written in atomic IndexedDB transactions. Working copies are stored automatically but are clearly distinguished from manually saved revisions. New untouched blank canvases are not added to the library. Folder and trash controls are gone. Previously removed native records are retained in the list with a clear label; opening the list never purges records. **Delete**, next to Open, requires a separate cancel-first confirmation. Confirming **Delete permanently** removes only that document, its working copy and all its revisions in one transaction. It cannot be undone; keep a downloaded file or workspace backup first. Deleting the active document opens a fresh blank canvas without creating a new saved entry. Other documents and downloaded copies are unaffected. Close other tabs editing the same document before deletion; separate browser tabs can still save their own in-memory copy.

The beta no longer contains the old workspace migration/reconciliation code or version-1 backup reader. Older databases are left untouched and are not opened automatically. Current native-version-2 backups contain all documents, working copies and revisions; imports validate the whole backup and create new identities without overwriting the existing library. Custom-library backups remain separate. Browser storage can be cleared externally, so download important files or a workspace backup.

## Clipboard interchange

Copy uses `application/x-gluffy-clipboard` version 2 with native structural identifiers. Paste accepts current version-2 native selections, including nested groups and referenced resources. Obsolete version-1 selections are rejected. Original text and opaque resource metadata are retained; `sourceReferencesPreserved` and the copy status message flag residual references. Namespace collision escapes follow the document contract. Malformed versions/identifiers, duplicate JSON fields and unsafe numeric tokens are refused before document mutation.

Duplicate/history operations retain native identifiers directly. Native files and clipboard selections accept version 2 only; explicit `.gliffy` imports remain supported.

## Verification

Native-file and model tests cover complete records, native identifiers, untrusted imports, file bounds and repeated save/open. Workspace unit and IndexedDB transaction tests cover the single list, revision ownership, restore/recovery, backup validation, delayed writes, quota/abort failures and reload. Actual-editor DOM tests cover row details, chosen-document restoration, search races, close during reads and storage errors. DOM and fake-indexeddb tests are not browser-engine acceptance.

For browser acceptance, save a document twice after an edit, expand its row, restore the older revision, and reload. Confirm that the document still has the restored contents and all revisions remain. Verify two different documents have independent histories and a working copy is visible without a manual save. Import `fixtures/imports/sample.gliffy`, save a `.gluffy` and reopen it separately to check the explicit import feature.
