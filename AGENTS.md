# Working on Gluffy

- This is a standalone browser application. Keep the basic editing workflow usable without accounts, Confluence, cloud storage, or network APIs.
- Use native ES modules and the Node built-in test runner. Avoid adding runtime dependencies without a concrete need.
- Complete native document records are the source of truth; Gliffy JSON is translated only at the import boundary. Do not rebuild imported documents from the visible projections or discard unknown fields.
- Treat imported HTML, links, SVG, styles, and embedded resources as untrusted. Render plain text and safe local graphics; do not fetch imported URLs or execute imported markup.
- Keep unsupported objects read-only until their format and edits have meaningful tests. Preserve them when editing supported objects.
- Never commit private/customer diagrams. Keep local samples for that purpose under ignored `private-fixtures/`.
- Run `npm test` and `npm run build` after changes to the document model or editor. Check relevant browser interactions for UI changes.
- Distinguish structural import-data preservation, visual import fidelity, and native save/reopen behavior. Downloads are `.gluffy`; do not imply source-format export or application round-trip compatibility.
- Do not deploy or expose diagrams unless the user explicitly requests that action. Any pull request must be a draft.
