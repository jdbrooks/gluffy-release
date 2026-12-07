import { parseRichText } from './richtext.js';

/** Existing links are read-only metadata. Only an explicit Open link may navigate. */
export function safeWebLink(value) {
  if (typeof value !== 'string' || value.length > 2000) return '';
  try {
    const escaped = value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const link = parseRichText(`<a href="${escaped}">link</a>`)[0]?.link;
    if (!link) return '';
    const url = new URL(link);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
  } catch { return ''; }
}

export function objectWebLink(raw) {
  const metadataLink = safeWebLink(raw?.gluffy?.link);
  if (metadataLink) return metadataLink;
  const labels = raw?.graphic?.type === 'Text' ? [raw] : (raw?.children || []).filter(child => child.graphic?.type === 'Text');
  for (const label of labels) {
    try {
      for (const run of parseRichText(label.graphic.Text?.html || '')) {
        const link = safeWebLink(run.link);
        if (link) return link;
      }
    } catch { /* Invalid imported text stays preserved and cannot cause navigation. */ }
  }
  // Imported Gliffy linkMap records are opaque, never guessed or executed.
  return '';
}
