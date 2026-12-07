# Synthetic fixtures

General editor, printing, routing and acceptance examples are native `.gluffy`
version-2 files. Open them directly in Gluffy. A native file includes the native
envelope and identifiers; changing a filename alone is not a conversion.

`imports/sample.gliffy` is deliberately retained in its original source format
to test `.gliffy` importing. Keep import-only examples under `imports/` and use
native files for every general editor example. Tests also construct legacy input
from native examples in memory to retain broad import-preservation coverage.

Run `npm run fixture:acceptance` to regenerate `acceptance.gluffy` from original
synthetic artwork. None of these files contains private customer diagrams.
