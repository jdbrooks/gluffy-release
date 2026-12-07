# Gluffy

A standalone, browser-local diagram editor. Create diagrams, import existing files, and keep editing in Gluffy's native `.gluffy` format—without an account, Confluence, or a cloud-storage service.

[Try the app](https://lucent-snickerdoodle-eda78d.netlify.app/)

## Run locally

Requires **Node.js 22 or later**.

```sh
npm ci
npm start
```

Open **http://127.0.0.1:4173**. Use `PORT=4180 npm start` to choose another port. The app uses native ES modules and has no runtime npm dependencies; installed dependencies support development and tests.

## What you can do

- Draw, connect, resize, rotate, group, align, and arrange shapes with undo/redo and keyboard controls.
- Use built-in shape libraries and templates for flowcharts, networks, UML-style diagrams, mindmaps, wireframes, and more.
- Format text, add connector labels, work with layers, and insert images, tables, swimlanes, and simple charts.
- Create custom shape libraries from local images and supported SVG artwork.
- Keep local working copies and saved revisions, download editable files, export SVG/PNG/JPG, or print and save PDF through the browser.

The **File** menu contains native Open, Import, Local documents, Download, Export, and Print commands. The toolbar's help dialog lists shortcuts and import formats. See [feature coverage and limits](docs/FEATURE_MATRIX.md) for details.

## Files and imports

**`.gluffy` is Gluffy's native editing format.** Use **File → Open .gluffy…** to reopen a document and **Download .gluffy** to keep a copy. Current native files use a version-2 JSON envelope; unsupported native versions are refused.

**`.gliffy` is an import format.** Choose **File → Import .gliffy / other…**, inspect the result, then download a `.gluffy` copy. Importing does not overwrite the original. Gluffy does not export changes back to Gliffy, draw.io, or Visio formats.

| Input | Scope |
| --- | --- |
| Gliffy `.gliffy`, `.gon`, `.json` | Gliffy diagram JSON; `.json` also recognizes current native Gluffy content. |
| draw.io `.drawio`, `.xml` | Supported draw.io XML and compressed pages; arbitrary XML is not a diagram format. |
| Visio `.vdx`, `.vsdx` | Limited conversion of basic geometry, text, and connectors. Binary `.vsd` is unsupported. |
| `.gxml` | Supported diagram JSON directly, or Gliffy JSON in an XML text/CDATA wrapper. Legacy XML-only GXML is unsupported. |

Complete document records retain unknown imported fields and source data; rendering projections do not replace them. Unsupported objects may appear as read-only placeholders. Structural preservation, visual fidelity, and native save/reopen are separate checks: keep originals and inspect conversions before relying on them. Native `.gluffy` files are intended for Gluffy, not for reopening in the source application.

See [import formats and limits](docs/FORMATS.md), [Gliffy import compatibility](docs/COMPATIBILITY.md), and the [native file format](docs/GLUFFY_FORMAT.md).

## Local storage and privacy

Diagram editing does not require uploads or network APIs. Documents, working copies, revisions, and custom libraries stay in the browser profile or files you download. Imported markup is treated as untrusted, and imported URLs are not fetched automatically; explicitly opening a web link can navigate to an external site.

Local documents do **not** sync between devices, browser profiles, or site addresses. Anyone with access to the browser profile may be able to read them. Clearing site data, storage limits, or unavailable browser storage can remove or prevent persistence. Download important `.gluffy` files or a workspace backup; custom libraries have separate import/export backups.

## Development

```sh
npm test
npm run build
```

Tests use Node's built-in runner, Happy DOM, and fake IndexedDB. `npm run test:ui` runs the editor DOM suites separately. These simulations do not establish browser rendering, print fidelity, or cross-application interoperability.

The build creates static files in `dist/` and records source revision information in `dist/version.json`. Building does not deploy. Keep private/customer diagrams out of Git; use the ignored `private-fixtures/` directory for local samples.

## Documentation

- [Custom shape libraries](docs/CUSTOM_LIBRARIES.md)
- [Connection points and line tools](docs/CONNECTION_POINTS.md) · [Connector labels](docs/CONNECTOR_LABELS.md)
- [Image export](docs/EXPORTING.md) · [Printing](docs/PRINTING.md)
- [Native model and local storage](docs/NATIVE_MODEL.md)
- [Verification and remaining checks](docs/VERIFICATION.md)
- [Deployment](docs/DEPLOYMENT.md)
- [Artwork and third-party licence notices](docs/ASSETS.md)

Gluffy is independently developed.

## License

This project currently has no project license. Third-party artwork retains its own [license notices](docs/ASSETS.md).
