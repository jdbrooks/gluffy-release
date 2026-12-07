# Print setup and pagination

Choose **File → Print / Save PDF…**, Ctrl/⌘+P with the canvas focused, or **Page settings → Print setup / Save PDF…**.

- Paper: US Letter, US Legal, Tabloid, A3 or A4, in portrait or landscape.
- Uniform margins: 0–50 mm. Zero margins require a printer that supports borderless output; PDF output does not have this physical-printer restriction.
- Area: the entire visible diagram, including rendered text/stroke padding, or the canvas page clipped to its dimensions.
- Fit to one sheet: preserve the aspect ratio and centre the selected area within the printable rectangle. Small diagrams can be enlarged.
- Tile across sheets: use 10–400% scale. At 100%, one diagram unit is one CSS pixel, or 96 units per inch. Tiles print left to right, then top to bottom, without overlap. Partial final tiles stay on separate sheets and do not reveal artwork beyond the chosen canvas area.
- Preview: sheet count, rows/columns, effective scale and a cropped diagram with numbered boundaries. The preview represents printable rectangles, not physical margin strips. Numbers and dashed boundaries are guides, not printed artwork.
- **Apply setup** stores settings and optional canvas page-break guides in the diagram with one undo step. **Print / Save PDF…** prints the staged choices without changing the saved diagram. Closing setup discards staged choices. Saved guides recalculate when artwork changes.

Canvas width/height and print paper are independent. A canvas preset does not change print setup. Printing uses the current visible projection, including transient layer visibility in interactive preview. Unsupported objects keep their on-screen placeholders.

## Browser output

Gluffy creates separate vector SVG sheets with physical millimetre dimensions and CSS page breaks. Embedded image sources are decoded and fonts are awaited before the application opens the browser print dialog. SVG definitions are scoped per sheet so arrowheads do not bind to another page or the editor canvas. Native browser-menu printing uses the saved settings synchronously; allow images/fonts to finish loading first on that path.

Select matching paper, 100% scale and no headers/footers in the browser print dialog. Browser settings, printer drivers and printable hardware margins can override CSS page size. Save PDF is the browser's destination, not a separate PDF library. Cancelling a browser print dialog does not modify the diagram.

The sheets remain until the browser's `afterprint` event, rather than disappearing on a timer in browsers whose print call returns early. Opening setup clears any stale job left by a browser that did not send that event. If a saved layout has become too large, browser-menu printing emits an explanatory error sheet rather than exposing the editor UI.

## Persistence and safety limits

Preferences use the additive `stage.gluffy.print` extension. Existing native print metadata, stage geometry and unknown extension fields are not rewritten. Simply opening Print setup is non-mutating. These are local native preferences, not a source-format interchange contract.

Jobs are limited to 100 sheets and 100,000 projected SVG nodes across their sheets before cloning. Choose Fit, a smaller tile scale or larger paper if refused. Every printed page currently clones the safe diagram projection; large diagrams may still be slower. Embedded image decoding is deduplicated across sheets. Custom paper sizes, asymmetric margins, overlap/crop marks, manual page breaks and page-range selection inside Gluffy are not implemented. Use the browser's print range when needed.

No imported resource URL is fetched. Printing uses the existing safe SVG projection; no proprietary assets are included.

## Synthetic browser/PDF acceptance

`fixtures/print-pagination.gluffy` is original, public test artwork. It contains four labelled quadrants, a connector crossing sheet boundaries and an off-canvas sentinel.

1. Open the fixture. Print setup should report **4 sheets, 2 across × 2 down**, US Letter portrait, 0 mm margins, 100% tile scale, Canvas page.
2. Save PDF with matching paper, 100% scale and no headers/footers. Check four 8.5 × 11 inch pages, label order 1–4, connector continuity, no blank fifth page and no OUTSIDE CANVAS sentinel. Zero-margin printing on paper requires supported hardware.
3. Change orientation to landscape and confirm the sheet count recalculates. Change Fit to one sheet and verify the entire canvas fits and is centred on one page.
4. Switch to Entire diagram and verify the off-canvas sentinel is now included. Use the existing `fixtures/acceptance.gluffy` to check embedded images, rich labels, rotated objects and connector arrowheads in output.
5. Apply setup, download/reopen, undo/redo, cancel/reopen the print dialog, print twice, and use the browser's native Print menu. Confirm guides never appear in SVG exports or printed artwork.

Automated coverage proves geometry, preservation and simulated DOM behaviour. **Native browser/PDF rendering and physical printer output remain unverified by this implementation task.** This does not certify cross-browser physical fidelity.
