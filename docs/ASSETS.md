# Shape libraries and image resources

Gluffy's diagram-library paths and example templates are independently authored generic geometry. The optional icon catalog separately contains a bounded selection of openly licensed Lucide artwork, with its required notices below. No library contains copied proprietary artwork or stencils. Names such as UML, flowchart and database identify common diagram concepts, not affiliation with a vendor.

The libraries include flowchart symbols, UML-style cards, generic network equipment, ER-style entities, organisation cards, tables, swimlanes, simple floor-plan furniture and mind-map nodes. Templates are editable examples, not complete modelling-language validators or architectural/engineering drawings.

## Native-file compatibility

Library shapes use either native basic primitives, observed flowchart stencil identifiers, or native `graphic.Svg` objects referencing independently authored SVG XML in `embeddedResources.resources`. They also retain `gluffy.shapeId` metadata for Gluffy's editing controls. Complex artwork is embedded in the saved file rather than reduced to a rectangle. SVG resources carry bounded canvas dimensions and zero resource offsets. Gluffy can safely render supported imported native SVG resources, but unusual resource offsets and proprietary SVG constructs may differ visually or be refused while the original data remains preserved.

Raster images use native `graphic.Image.Image.url` local data URLs. Sanitized SVG images use native SVG objects and embedded resources. No image is uploaded or fetched remotely. Previously saved Gluffy resource extensions remain readable. Unknown resources are retained; insertion requiring an unsupported resource-container structure is cancelled. `syncLibraryResources(doc)` regenerates only Gluffy-owned library SVG artwork after edits, preserving other resources; editor save/export integration must invoke it. Tables and swimlane labels are included in generated SVG as plain text. UML and ER cards are simple editable labels, not semantic model objects. Exported tables and swimlanes remain SVG artwork in other editors, rather than their native table/swimlane tools.

The import schema and three additional stencil identifiers are based on public Gliffy JSON exports, not proprietary copied artwork:

- [Public native flowchart export](https://raw.githubusercontent.com/dumplehomin/Homentum/master/momentum.gliffy): `document.flowchart_v1`, `start_end.flowchart_v1`, and `rhombus.basic_v1`.
- [Docker documentation native export](https://github.com/portworx/docker_v1.9.0/blob/master/docs/userguide/networking/images/engine_on_net.gliffy): SVG object and embedded-resource schema.
- [Public installation diagram native export](https://github.com/surajn222/Nagios-Installation/blob/master/installation.gliffy): native Image object schema.

Those diagrams are referenced as import-format evidence only; none of their artwork is bundled. Matching schema and preserving JSON are distinct from visual import fidelity. Check imported rendering against source reference images and verify native `.gluffy` save/reopen separately. No universal lossless compatibility is claimed.

## Image handling

PNG, JPG, GIF and WebP are identified by file signature rather than extension alone. The limit is 8 MB per image and the document's native save limit also applies. Raster images are embedded, not linked.

SVG insertion accepts an intentionally strict standalone geometric subset. Scripts, event handlers, external references, stylesheets, foreign objects, images, reusable references, animation, filters and unknown elements/attributes are refused. It reconstructs allowlisted SVG elements and attributes. Complex artwork should be converted to a raster image by its owner before insertion. No remote font or image request is permitted.

Module tests cover native resource construction, safe rendering, unknown-field retention, transactional cancellation, image bounds and original geometry. Synthetic signature checks do not demonstrate full raster decoding. Native raster decoding and final UI behaviour still require browser verification in addition to module tests. The included generic floor-plan symbols do not provide measurements or building-code validation.

## Imported network stencil coverage

Gluffy recognizes the exact `network_v3` stencil identifiers `comm_link`, `switch_3d`, `wireless_modem_3d`, `rack_server_1u_3d`, `hub_3d`, `multi_u_server_3d`, `cloud`, `modem_3d`, `rack_2d`, `workstation_lcd_3d`, `telephone_3d`, `printer_3d`, `copier_3d`, `router_3d` and `firewall_3d`. Import translates their structural identifiers reversibly into native-v2 identifiers while retaining unknown data on save. Gluffy displays independently authored generic symbols for the same equipment concepts; it does not reproduce Gliffy's proprietary 3D artwork. Unknown stencil identifiers remain unmapped.

The additional generic communication link, wireless modem, equipment rack, rack server, telephone, printer and copier paths were drawn from semantic descriptions alone. No artwork, labels, image payloads or diagram fragments from user files are included in the project or tests. Tests use synthetic objects with standard stencil identifiers. `getLibraryCoverage(doc)` reports aggregate recognized-shape, image and group counts without diagram labels, filenames, URLs, object identifiers or resource contents. Schema recognition and safe data-URL validation do not prove visual import fidelity.

## Optional Lucide icon catalog

The catalog vendors **120 icons in six categories of 20**: Technology, Files, People and security, Business, Arrows, and Tools. Geometry and selected search tags come from [`lucide-static` 1.68.0](https://www.npmjs.com/package/lucide-static), downloaded from the npm registry. Package SHA-1: `62fd11d48e27a4ed6ef385817a10d2404bc207d6`. Its static SVG geometry is normalized to paths in `src/icon-catalog.js`; no package runtime, remote image, font or network service is required. The catalog and bundled notices occupy approximately 51 KB of source data. Optional categories allow the editor to keep its default palette bounded and reveal icons through category selection or search.

Lucide is ISC licensed; some icons derive from Feather and carry MIT notices. Both complete notices, including Lucide contributor and Cole Bemis copyrights, are retained in [`public/licenses/lucide.txt`](../public/licenses/lucide.txt). The upstream [Lucide license](https://lucide.dev/license) explains both licences. Icon definitions preserve catalog name/version metadata and save as native SVG objects with local embedded resources. Their embedded SVG includes the complete notices in a plain-text description. `getAssetNotices(doc)` supplies notices for standalone SVG exporters. This is open generic iconography, not a claim of affiliation with Lucide.

## BPMN, wireframes and charts

The additional original geometry covers ten common BPMN symbols, twelve common wireframe controls and two data-driven charts. BPMN is a visual notation starter: events, tasks, gateways and pools do not provide a process execution engine or full BPMN validation. Wireframe controls are editable diagram objects rather than executable form controls.

Bar and pie charts accept 1–16 named nonnegative values up to one billion, with names limited to 50 characters. Editing data regenerates geometry, plain-text labels and embedded native SVG. Pie slices use circular radii and numbered legends. Chart data stays in Gluffy metadata; other applications receive the SVG artwork rather than editable native chart semantics. No spreadsheet connection, time-series engine or external data fetch is implied. Actual browser rendering still needs application-level verification.
