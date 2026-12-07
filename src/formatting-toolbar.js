/** Contextual disclosure panels stay out of the canvas layout and keep native form semantics. */
export function createFormattingToolbar(root, { flush = () => true, cancel = () => {}, beforeOpen = () => true, fallbackFocus = () => null } = {}) {
  const panels = [...root.querySelectorAll('.format-popover')];
  let closing = false;
  const contains = (element, node) => !!node && typeof node.nodeType === 'number' && element.contains(node);
  function position(panel) {
    if (!panel.open) return;
    const anchor = panel.querySelector('summary').getBoundingClientRect(), body = panel.querySelector('.format-popover-panel');
    const preferred = Number(body.dataset.panelWidth) || (body.classList.contains('connector-choice-panel') ? 176 : 280);
    const width = Math.min(preferred, Math.max(0, window.innerWidth - 16));
    body.style.width = `${width}px`;
    body.style.left = `${Math.max(8, Math.min(anchor.left, window.innerWidth - width - 8))}px`;
    body.style.top = `${Math.min(anchor.bottom + 5, Math.max(8, window.innerHeight - 120))}px`;
    body.style.maxHeight = `${Math.max(100, window.innerHeight - anchor.bottom - 20)}px`;
  }
  function closeAll({ restoreFocus = false, discard = false, except = null } = {}) {
    if (closing) return true;
    const open = panels.filter(panel => panel.open && panel !== except);
    if (!open.length) return true;
    if (!discard && flush() === false) return false;
    closing = true;
    for (const panel of open) {
      const focused = contains(panel, document.activeElement);
      panel.open = false;
      if (focused && restoreFocus) (root.hidden || panel.hidden ? fallbackFocus() : panel.querySelector('summary'))?.focus({ preventScroll: true });
    }
    closing = false;
    return true;
  }
  for (const [index, panel] of panels.entries()) {
    const summary = panel.querySelector('summary'), body = panel.querySelector('.format-popover-panel');
    body.id ||= `format-panel-${index}`;
    body.setAttribute('role', 'group'); body.setAttribute('aria-label', summary.getAttribute('aria-label') || summary.textContent);
    summary.setAttribute('aria-controls', body.id);
    summary.addEventListener('pointerdown', event => { if (summary.getAttribute('aria-disabled') === 'true') event.preventDefault(); });
    summary.addEventListener('click', event => {
      if(summary.getAttribute('aria-disabled')==='true'){event.preventDefault();return;}
      const wasOpen = panel.open;
      if ((!wasOpen && beforeOpen() === false) || !closeAll({ except: wasOpen ? null : panel })) {
        event.preventDefault(); event.stopPropagation(); return;
      }
      // Toggle explicitly so closing a summary is not undone after closeAll.
      event.preventDefault(); panel.open = !wasOpen;
      if (panel.open) position(panel);
    });
    panel.addEventListener('toggle', () => {
      if (panel.open) { closeAll({ except: panel }); position(panel); }
    });
  }
  const outside = event => {
    const inside = panels.find(panel => contains(panel, event.target));
    if (!closeAll({ except: inside })) { event.preventDefault(); event.stopImmediatePropagation(); }
  };
  document.addEventListener('pointerdown', outside, true);
  document.addEventListener('click', outside, true);
  root.addEventListener('keydown', event => {
    const panel = event.target.closest('.format-popover');
    if (event.key === 'Escape' && panel?.open) {
      event.preventDefault(); event.stopPropagation(); cancel(); closeAll({ restoreFocus: true, discard: true });
    } else if (event.key === 'Escape' && event.target.closest('.quick-text-controls,.inline-formatting')) {
      event.preventDefault(); event.stopPropagation(); cancel();
    } else if (!event.ctrlKey && !event.metaKey && !event.altKey) event.stopPropagation();
  });
  root.addEventListener('focusout', event => {
    if (event.relatedTarget && !contains(root, event.relatedTarget)) closeAll();
  });
  window.addEventListener('resize', () => panels.forEach(position));
  root.closest('.actionbar')?.addEventListener('toolbarlayout', () => panels.forEach(position));
  root.closest('.actionbar')?.addEventListener('scroll', () => panels.forEach(position), true);
  return { closeAll, reposition: () => panels.forEach(position) };
}
