# Image export sizes

Choose **Export** or **File → Export…**, then SVG, PNG or JPG; Entire diagram, Page, Selection or Current view; a scale; and a background. The dialog shows the pixel dimensions and effective scale before downloading. Selection needs selected objects. Unsupported objects retain their visible placeholders.

- **100%, 200%, 300%, 400%:** use the chosen multiple of the selected area. Fractional output dimensions round up to a complete pixel. SVG keeps its vector viewBox and scales without the raster budget; embedded raster artwork remains raster.
- **Fit to Max Size:** available for PNG/JPG. Enlarge or reduce the area proportionally to the largest size within **16,384 pixels on either side and 64,000,000 total pixels**. The actual rounded pixel sizes are checked, so rounding cannot exceed the budget. A square fits to 8,000 × 8,000 pixels. This is Gluffy's explicit limit, not a promise to detect every browser's hardware limit.
- An oversized fixed percentage is refused before raster decoding or allocation. Choose Fit to Max Size, a smaller area, or SVG. Fixed percentages are never silently reduced.
- Background accepts supported CSS colours. Use `none` for transparent SVG/PNG. JPEG has no transparency; transparent regions become white. A selected solid background is retained.

Exporting never changes native diagram data, saved visibility, print setup or undo history. Output uses the current visible projection, using saved layer visibility. Page-break guides, selections, resize handles and editor chrome are excluded. The whole chosen area stays in the viewBox; pixel rounding can add less than a pixel of padding rather than stretching the artwork.

## Resource limits and cancellation

A 64-million-pixel canvas alone can require 256 MB. Decoded artwork, image buffers and encoding need additional memory. Browsers or devices may reject exports below the application limits, or become slow under memory pressure. The limits are ceilings, not a guarantee that maximum output will fit every device. Use a smaller percentage/area or SVG after a failure. Higher export resolution does not add detail to embedded raster images.

PNG/JPG encoding runs one job at a time. Repeated download clicks do not create concurrent large canvases; controls are disabled while preparing. Close the dialog or press Escape to cancel pending work without downloading. Temporary object URLs and canvas surfaces are released on success, failure or cancellation. Browser downloads that have already started cannot be recalled by closing the dialog.

The existing safe SVG projection is reused. Imported remote URLs are not fetched and no proprietary assets are added. Print/PDF uses its separate print setup and is not constrained by these raster sizes.

## Verification and remaining acceptance

Automated unit checks cover fixed scales, up/down fitting, fractional limits, wide/tall areas and invalid dimensions. Simulated editor checks cover SVG dimensions/viewBox, PNG/JPG allocation sizes, JPEG transparency fallback, oversize recovery, no-selection errors, SVG/fit switching, native-data preservation, repeated requests, queued dialog close, cancelled decode/encode, and recoverable decode/context/encode failures. The canvas and image shims do **not** verify pixels.

Actual Chromium raster acceptance could not run in the execution environment: the installed browser failed before startup because its socket creation was not permitted, including the supported escalation attempt. Real browser PNG/JPG content, embedded-image fidelity, cross-browser memory limits remain unverified.

For acceptance in a normal browser, open the synthetic `fixtures/acceptance.gluffy`, export SVG/PNG/JPG at 400%, and confirm label text, rotation, images, connector arrows and backgrounds. Inspect decoded image dimensions against the dialog, then try Fit to Max Size on Page, a selection and Current view. Exercise a too-large fixed percentage, retry Fit, close while preparing, reopen and export twice. Native download before/after should be identical.
