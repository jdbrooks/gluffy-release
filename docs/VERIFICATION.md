# Verification

## Automated checks

```sh
npm ci
npm test
npm run build
```

The test suite uses Node's built-in runner, Happy DOM and fake IndexedDB. It covers native files and identifier validation; imported JSON preservation; editing/history; connectors, routes and labels; text and styles; libraries/assets; supported converters; exports/printing configuration; storage transactions and recovery; menus, toolbar layout and keyboard scope.

`npm run test:ui` runs the editor DOM suites separately. DOM, SVG geometry, canvas metrics and native-control shims exercise application state and event wiring, but do not establish browser pixel fidelity or native dialog/download behaviour. fake IndexedDB tests do not reproduce every browser storage or quota failure.

Run the commands for the current revision rather than relying on historical test counts.

## Native files and imports

Synthetic fixtures are committed under `fixtures/`; source-format examples are confined to `fixtures/imports/`. Native `.gluffy` save/reopen and import-record preservation are tested independently.

Structural JSON preservation, rendered appearance and interoperability with another application are separate claims. Gluffy imports supported source formats and saves editable native files; it does not export edited source-format documents. No universal visual or lossless compatibility is certified. See [compatibility](COMPATIBILITY.md) and [format-specific limits](FORMATS.md).

Private sample diagnostics are optional:

```sh
npm run check:samples -- /path/to/private/exports private-fixtures/roundtrip
GLUFFY_PRIVATE_FIXTURES=/path/to/private/exports npm run test:ui
```

Inputs and diagnostic outputs can contain private content. Keep them out of Git, builds, issue attachments and public test environments.

## Browser acceptance

For changes to editing or persistence, check the relevant paths in a real browser using synthetic data on an isolated origin:

- Pointer selection, movement, resize/rotate and connection handles, snapping, reconnection and cancellation.
- Menu/toolbar mouse and keyboard behaviour, focus restoration, inline text and independent connector labels.
- SVG/raster export dimensions, transparency and output bounds; browser print/PDF settings.
- Local working copies, saved revisions, restore, reload and separate-document histories.
- Imported examples against reference images, followed by native download/reopen.
- Narrow windows, other browsers, touch input, accessibility and larger diagrams as applicable.

Earlier browser sessions exercised portions of these workflows on earlier revisions. They do not certify every control or the current version across browsers. Storage-pressure failures, concurrent tabs, raster/print fidelity and broader converter coverage need explicit checks when affected.
