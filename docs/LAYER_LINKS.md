# Imported links and preserved interaction metadata

The editor no longer offers Interact mode, interactive layer actions, popup notes, or link/note authoring. These features are removed rather than moved into an advanced panel.

For a single selected object with an existing safe web link, use **Open link** from its right-click or Shift-F10 menu. The menu item's tooltip shows the destination. Opening is an explicit action in a new tab with `noopener,noreferrer`; selecting, rendering and importing never fetch a link. Locked and unsupported objects may expose this read-only action, as can connector labels. Only HTTP and HTTPS URLs that pass the bounded safe-link parser are offered. Other schemes, malformed URLs, control characters and invisible direction characters are rejected.

## Import preservation

- Safe hyperlinks from imported rich-text anchors remain available. Existing `gluffy.link` values are also readable, without an editor for changing them.
- Imported Gliffy `linkMap` records remain opaque and unchanged. Their schema is not guessed and native actions are not executed.
- Imported notes, `gluffy.layerActions`, unknown metadata, object hierarchy and saved layer visibility remain in the source document and survive native save/reopen. No automatic migration or data stripping is introduced.
- Ordinary formatting does not author links or notes. Existing rich-text editing still preserves safe imported links when formatting selected text. Replacing text explicitly can replace its text formatting as documented.
- Layer visibility and layer management remain available independently of the removed action system.

`fixtures/layer-navigation.gluffy` remains a synthetic preservation fixture. Its previous actions no longer run; it checks native preservation of inert metadata, not imported interaction behavior.

## Verification

Model and simulated-DOM tests cover rejected link/note writes, safe and unsafe links, inert unknown action metadata, imported rich-text links on shapes, locked/unsupported objects and connectors, explicit keyboard navigation, unrelated formatting, undo, and structural native save/reopen. These checks do not establish real-browser appearance or imported interaction fidelity. No preview browsing was used for this removal.
