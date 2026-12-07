// Native disclosure menus keep Tab/Enter/Space and touch activation. Only menus
// being used with a mouse dismiss on hover exit; keyboard focus is never a timer.
export function createMenubar(bar) {
  const document = bar.ownerDocument, window = document.defaultView;
  const menus = [...bar.children].filter(node => node.matches('details'));
  const states = new Map(menus.map(menu => [menu, {mode: 'keyboard', timer: null}]));
  const contains = (menu, node) => !!node?.nodeType && menu.contains(node);
  const cancel = menu => {
    const state = states.get(menu);
    if (state.timer !== null) window.clearTimeout(state.timer);
    state.timer = null;
  };
  const close = (menu, restoreFocus = false) => {
    cancel(menu);
    if (!menu.open) return;
    if (restoreFocus && contains(menu, document.activeElement)) {
      menu.querySelector('summary')?.focus({preventScroll: true});
    }
    menu.open = false;
  };
  const closeAll = (restoreFocus = true) => menus.forEach(menu => close(menu, restoreFocus));
  for (const menu of menus) {
    const state = states.get(menu), summary = menu.querySelector('summary');
    menu.addEventListener('pointerdown', event => {
      // Native select popups can extend outside our DOM hit area. Keep their
      // menu open until an explicit dismissal, then reset on summary activation.
      if (event.target.closest('summary') === summary || state.mode !== 'control') {
        state.mode = event.target.closest('select') ? 'control' : event.pointerType === 'mouse' ? 'mouse' : 'touch';
      }
      cancel(menu);
    });
    menu.addEventListener('pointerenter', event => {
      if (event.pointerType === 'mouse') cancel(menu);
    });
    menu.addEventListener('pointerleave', event => {
      if (!menu.open || event.pointerType !== 'mouse' || state.mode !== 'mouse' || contains(menu, event.relatedTarget)) return;
      cancel(menu);
      // Bridge the small gap between a summary and its absolutely positioned
      // panel, and allow an accidental exit to be corrected without flicker.
      state.timer = window.setTimeout(() => {
        state.timer = null;
        if (state.mode === 'mouse') close(menu, true);
      }, 180);
    });
    summary.addEventListener('click', event => {
      if (event.detail === 0 && !event.pointerType) state.mode = 'keyboard';
      cancel(menu);
      menus.filter(other => other !== menu).forEach(other => close(other));
    });
    menu.addEventListener('toggle', () => {
      if (menu.open) menus.filter(other => other !== menu).forEach(other => close(other));
      else cancel(menu);
    });
    menu.addEventListener('keydown', event => {
      state.mode = 'keyboard';
      cancel(menu);
      if (event.key === 'Escape' && menu.open) {
        event.preventDefault();
        event.stopPropagation();
        close(menu, true);
      } else if (!event.ctrlKey && !event.metaKey && !event.altKey) {
        // Native controls handle their own keys. Do not let menu keystrokes
        // reach canvas shortcuts (for example, arrows moving a selected shape).
        event.stopPropagation();
      }
    });
    menu.addEventListener('focusout', event => {
      if (!contains(menu, event.relatedTarget)) close(menu);
    });
  }
  document.addEventListener('click', event => {
    for (const menu of menus) if (!contains(menu, event.target)) close(menu);
  });
  window.addEventListener('blur', () => closeAll());
  return {closeAll};
}
