import { createConnectorDropdown } from './connector-dropdown.js';

export function textAlignmentPreview(doc, value) {
  const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
  const path = doc.createElementNS(svg.namespaceURI, 'path');
  const start = value === 'right' ? 9 : value === 'center' ? 6 : 3;
  path.setAttribute('d', `M3 4h18M${start} 8h12M3 12h18M${start} 16h12M3 20h18`);
  path.setAttribute('fill', 'none'); path.setAttribute('stroke', 'currentColor'); path.setAttribute('stroke-width', '2');
  svg.append(path); return svg;
}

/** A compact mirror of the existing object-alignment field, preserving its edit/undo path. */
export function createTextAlignment(source, details, { flush = () => true } = {}) {
  const doc = source.ownerDocument, summary = details.querySelector('summary'), panel = details.querySelector('.format-popover-panel');
  const select = source.cloneNode(true); select.removeAttribute('id'); select.setAttribute('aria-label', 'Text alignment');
  panel.append(select);
  const dropdown = createConnectorDropdown(select, panel, { preview: value => textAlignmentPreview(doc, value), beforeChange: flush });
  panel.classList.add('text-alignment-panel');
  function sync() {
    select.disabled = source.disabled;
    select.value = source.value; select.dataset.mixed = source.dataset.mixed || 'false';
    const mixed = source.dataset.mixed === 'true';
    const label = mixed ? 'Mixed' : [...source.options].find(option => option.value === source.value)?.textContent || 'Mixed';
    summary.setAttribute('aria-label', `Text alignment: ${label}`);
    summary.title = `Text alignment: ${label}. Applies to whole labels.`;
    summary.setAttribute('aria-disabled', String(source.disabled)); summary.tabIndex = source.disabled ? -1 : 0;
    summary.querySelector('.text-alignment-preview').replaceChildren(textAlignmentPreview(doc, mixed ? 'left' : source.value));
    summary.dataset.mixed = String(mixed);
    dropdown.sync();
    if (source.disabled) details.open = false;
  }
  select.addEventListener('change', () => {
    source.value = select.value;
    source.dispatchEvent(new doc.defaultView.Event('input', { bubbles: true }));
    source.dispatchEvent(new doc.defaultView.Event('change', { bubbles: true }));
    sync();
  });
  source.addEventListener('change', sync);
  sync();
  return { sync };
}
