/** Direct visual choices backed by the original select and its change events. */
export function createConnectorDropdown(select, panel, { preview, beforeChange = () => true }) {
  const doc = select.ownerDocument, details = panel.closest('details'), summary = details.querySelector('summary');
  const choices = doc.createElement('div');
  choices.className = 'connector-choice-grid';
  choices.setAttribute('role', 'group');
  const label = select.closest('label') || (select.id ? doc.querySelector(`label[for="${select.id}"]`) : null);
  choices.setAttribute('aria-label', select.getAttribute('aria-label') || label?.firstChild?.textContent.trim() || 'Connector options');
  panel.classList.add('connector-choice-panel');
  panel.prepend(choices);
  const field = select.closest('label') || select;
  let built = false;
  function sync(build = false) {
    if (select.hasAttribute('aria-label')) choices.setAttribute('aria-label', select.getAttribute('aria-label'));
    field.hidden = true;
    if (label && label !== field) label.hidden = true;
    if (!built && !details.open && !build) return;
    built = true;
    for (const option of select.options) {
      let button = [...choices.children].find(node => node.dataset.connectorValue === option.value);
      if (!button) {
        button = doc.createElement('button'); button.type = 'button';
        button.dataset.connectorValue = option.value;
        choices.append(button);
      }
      if (!button.firstChild) button.append(preview(option.value));
      button.title = option.textContent;
      button.setAttribute('aria-label', option.textContent);
      button.setAttribute('aria-pressed', String(select.dataset.mixed !== 'true' && select.value === option.value));
      button.disabled = select.disabled || option.disabled;
    }
    for (const button of [...choices.children]) if (![...select.options].some(option => option.value === button.dataset.connectorValue)) button.remove();
  }
  choices.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || button.disabled || select.disabled || beforeChange() === false) return;
    select.value = button.dataset.connectorValue;
    select.dispatchEvent(new doc.defaultView.Event('input', { bubbles: true }));
    select.dispatchEvent(new doc.defaultView.Event('change', { bubbles: true }));
    sync();
    if (select.getAttribute('aria-invalid') !== 'true') {
      details.open = false; summary.focus({ preventScroll: true });
    }
  });
  const enabled = () => [...choices.children].filter(button => !button.disabled);
  const focusChoice = last => {
    sync(); const buttons = enabled();
    (last ? buttons.at(-1) : buttons.find(button => button.getAttribute('aria-pressed') === 'true') || buttons[0])?.focus();
  };
  summary.addEventListener('keydown', event => {
    if (event.isComposing || event.keyCode === 229 || !['ArrowDown', 'ArrowUp'].includes(event.key)) return;
    event.preventDefault(); event.stopPropagation();
    if (select.disabled || summary.getAttribute('aria-disabled') === 'true') return;
    // Use the normal disclosure path so validation and beforeOpen guards run.
    if (!details.open) summary.click();
    if (details.open) focusChoice(event.key === 'ArrowUp');
  });
  choices.addEventListener('keydown', event => {
    if (event.isComposing || event.keyCode === 229) return;
    const buttons = enabled(), current = buttons.indexOf(doc.activeElement);
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); details.open = false; summary.focus(); return; }
    if (!['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault(); event.stopPropagation();
    const index = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (current + (['ArrowDown', 'ArrowRight'].includes(event.key) ? 1 : -1) + buttons.length) % buttons.length;
    buttons[index]?.focus();
  });
  details.addEventListener('toggle', () => { if (details.open) sync(); });
  // Refresh before native details opening, including programmatically changed selects.
  summary.addEventListener('click', () => sync(true));
  sync();
  return { sync, choices, field };
}

export function connectorRoutePreview(doc, value) {
  const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 36 20'); svg.setAttribute('aria-hidden', 'true');
  const path = doc.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', { orthogonal: 'M4 16V4h28', straight: 'M4 16 32 4', rounded: 'M4 16V9Q4 4 9 4h23', curved: 'M4 16C20 16 16 4 32 4' }[value] || 'M4 10h28');
  path.setAttribute('fill', 'none'); path.setAttribute('stroke', 'currentColor'); path.setAttribute('stroke-width', '1.5');
  svg.append(path); return svg;
}
