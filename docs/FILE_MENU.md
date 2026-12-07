# File controls without duplicate chrome

The document header keeps the diagram name, local/save status and one primary **Save .gluffy** button. **Open .gluffy…**, **Import .gliffy / other…**, **Local documents…** and **Export…** now have one home in **File**, rather than duplicates in the header or drawing toolbar. Existing File commands for templates, local save, revisions, image insertion, print and page settings remain available.

Save is deliberately prominent: Gluffy is browser-local, and downloading a `.gluffy` copy is an important preservation step. The button's tooltip explains that it downloads a copy. File uses the same **Save .gluffy** wording, while **Save to local library** remains a distinct browser-storage operation. The diagram name and live save status remain visible. The drawing toolbar stays focused on selection, connectors, editing and help.

## Scope

Reviewed against main `591ccf63` and integrated with the menu-dismissal fix, inline formatting and bulk-label safeguards on exact main `c24f8fee` on 2026-11-04. This change removes four redundant controls; it does not remove commands or combine native opening with external-format import. Native Open and Import keep their existing, separate file filters and handlers. No import/export format, document model, saved data, storage or permission behavior changes.

## Verification

Six editor DOM regressions cover unique element IDs and one visible header action; File placement and native input filters; exactly-once Open/Import activation, repeat/cancel and Ctrl/⌘ O; exactly-once Save through header/File/Ctrl/⌘ S; imported unknown-data preservation and native reopen; local documents and Ctrl/⌘ Shift S; and File export/print dialogs. Integration with the menu-dismissal controller checks focus returns to the visible File summary after native picker commands and closing Export. Existing suites cover document preservation, editing, export options and storage.

**612/612 tests**, production build and diff checks passed with the menu controller integrated. Independent review found no remaining blockers.

These are automated DOM simulations, not browser rendering or operating-system file-picker tests. No deploy preview was opened. Browser visual and native-dialog acceptance remain distinct from the automated checks.
