/** A single row with a disclosure for controls that do not fit. Move, never clone,
 * controls within their original forms so query scopes and listeners stay intact. */
export function createToolbarOverflow(root, {beforeClose = () => true, cancel = () => {}, retainOnFocus = () => false} = {}) {
  const doc = root.ownerDocument, win = doc.defaultView;
  const row = root.querySelector('.toolbar-primary');
  const next = root.querySelector('#toolbar-overflow-toggle');
  const containers = '.toolbar-context,.selection-tools,.selection-formatting';
  const items = [];
  function collect(parent) {
    for (const child of [...parent.children]) {
      if (child.classList.contains('visually-hidden')) continue;
      if (child.matches(containers)) collect(child);
      else items.push(child);
    }
  }
  collect(row);
  const homes = new Map(), hosts = new Map(), frames = new Map();
  const originalWidths = new Map(items.map(item => [item, item.style.width]));
  for (const item of items) {
    const parent = item.parentElement, anchor = doc.createComment('toolbar control');
    parent.insertBefore(anchor, item); homes.set(item, anchor);
    if (!hosts.has(parent)) {
      const host = doc.createElement('div'); host.className = 'toolbar-overflow-host';
      host.id = `toolbar-overflow-host-${hosts.size}`; host.hidden = true;
      parent.append(host); hosts.set(parent, host);
    }
  }
  // A parent's overflow stays after its last original control, before later
  // nested groups. This keeps Tab order aligned with the visual control order.
  for (const [parent, host] of hosts) {
    const last = items.filter(item => homes.get(item).parentElement === parent).at(-1);
    if (last) last.after(host);
  }
  function visible(element) {
    for (let ancestor = element; ancestor && ancestor !== row; ancestor = ancestor.parentElement) {
      if (ancestor.hidden || win.getComputedStyle(ancestor).display === 'none') return false;
    }
    return true;
  }
  const notifyLayout = () => root.dispatchEvent(new win.Event('toolbarlayout', {bubbles:true}));
  const inOverflow = target => [...hosts.values()].some(host => host.contains(target));
  const overflowItems = () => items.filter(item => item.parentElement.classList.contains('toolbar-overflow-clip'));
  const panel = doc.createElement('div');
  panel.id = 'toolbar-overflow-panel'; panel.className = 'toolbar-overflow-panel';
  panel.hidden = true; panel.tabIndex = 0; panel.setAttribute('role', 'group');
  panel.setAttribute('aria-label', 'More toolbar controls');
  const spacer = doc.createElement('div'); spacer.className = 'toolbar-overflow-spacer'; panel.append(spacer);
  root.append(panel);
  panel.setAttribute('aria-owns', [...hosts.values()].map(host => host.id).join(' '));
  next.setAttribute('aria-controls', panel.id);
  next.setAttribute('aria-expanded', 'false');
  next.removeAttribute('aria-disabled');
  let queued = false, updating = false, lastFocus = null;
  function move(parent, item, before = null) {
    if (item.parentElement === parent && item.nextSibling === before) return;
    if (parent.moveBefore) parent.moveBefore(item, before);
    else parent.insertBefore(item, before);
  }
  // Fallback reparenting must not commit an inline edit through synthetic blur.
  for (const type of ['blur','focusout']) root.addEventListener(type, event => {
    if (updating) event.stopImmediatePropagation();
  }, true);
  let positions = [], panelTop = 0, viewportHeight = 0;
  function paintScroll() {
    for (const {item, x, y, height, width} of positions) {
      const frame = frames.get(item), top = y - panel.scrollTop;
      const clippedTop = Math.max(8, top), clippedBottom = Math.min(viewportHeight - 8, top + height);
      frame.style.left = `${x}px`; frame.style.top = `${panelTop + clippedTop}px`;
      frame.style.width = `${width}px`; frame.style.height = `${Math.max(0, clippedBottom - clippedTop)}px`;
      frame.style.visibility = clippedBottom <= clippedTop ? 'hidden' : '';
      frame.scrollTop = 0; frame.scrollLeft = 0;
      item.style.top = `${top - clippedTop}px`;
    }
    notifyLayout();
  }
  panel.addEventListener('scroll', paintScroll);
  panel.addEventListener('keydown', event => {
    if (!['ArrowDown','ArrowUp','PageDown','PageUp','Home','End'].includes(event.key)) return;
    event.preventDefault();
    if (event.key === 'Home') panel.scrollTop = 0;
    else if (event.key === 'End') panel.scrollTop = panel.scrollHeight;
    else panel.scrollTop += (event.key.endsWith('Up') ? -1 : 1) * (event.key.startsWith('Page') ? viewportHeight / 2 : 38);
    paintScroll();
  });
  function ensureVisible(element) {
    const entry = positions.find(({item}) => item === element || item.contains(element));
    if (!entry) return;
    // Within a tall group, reveal the focused field rather than repeatedly
    // jumping back to the group's top. Fixed nested menus manage their own view.
    if (element.closest('.format-popover-panel,.colour-picker,.connector-type-menu')) return;
    const itemBounds = entry.item.getBoundingClientRect(), bounds = element.getBoundingClientRect();
    const offset = element === entry.item ? 0 : bounds.top - itemBounds.top;
    const y = entry.y + (Number.isFinite(offset) ? offset : 0);
    const height = Math.min(bounds.height || entry.height, viewportHeight - 24);
    if (y < panel.scrollTop + 8) panel.scrollTop = Math.max(0, y - 12);
    else if (y + height > panel.scrollTop + viewportHeight - 8) panel.scrollTop = Math.max(0, y + height - viewportHeight + 12);
    paintScroll();
  }
  function position() {
    const bounds = next.getBoundingClientRect();
    const maximum = Math.min(420, win.innerWidth - 16);
    const shown = overflowItems().filter(visible);
    for (const item of shown) item.style.maxWidth = `${maximum - 24}px`;
    const natural = shown.reduce((sum, item) => sum + item.getBoundingClientRect().width + 8, 16);
    const width = Math.min(maximum, Math.max(180, natural));
    const left = Math.max(8, Math.min(bounds.right - width, win.innerWidth - width - 8)), top = bounds.bottom + 6;
    panel.style.width = `${width}px`;
    panel.style.left = `${Math.max(8, Math.min(bounds.right - width, win.innerWidth - width - 8))}px`;
    panel.style.top = `${bounds.bottom + 6}px`;
    positions = [];
    let x = 12, y = 12, lineHeight = 0;
    for (const item of overflowItems()) {
      const frame = frames.get(item);
      frame.style.visibility = 'hidden';
      if (!visible(item)) continue;
      item.style.maxWidth = `${width - 24}px`;
      const rect = item.getBoundingClientRect(), itemWidth = rect.width, height = rect.height;
      if (x > 12 && x + itemWidth > width - 12) { x = 12; y += lineHeight + 8; lineHeight = 0; }
      positions.push({item, x:left+x, y, height, width:itemWidth});
      x += itemWidth + 8; lineHeight = Math.max(lineHeight, height);
    }
    // Right-align each visual row beneath the disclosure, preserving DOM order.
    for (const rowY of new Set(positions.map(entry => entry.y))) {
      const entries = positions.filter(entry => entry.y === rowY);
      const end = Math.max(...entries.map(entry => entry.x + entry.width));
      const shift = Math.max(0, left + width - 12 - end);
      for (const entry of entries) entry.x += shift;
    }
    const height = y + lineHeight + 12;
    panelTop = Math.max(8, Math.min(top, win.innerHeight - Math.min(height, win.innerHeight - 16) - 8));
    viewportHeight = Math.min(height, win.innerHeight - panelTop - 8);
    panel.style.top = `${panelTop}px`; panel.style.height = `${viewportHeight}px`;
    // The panel height is border-box; a full-height spacer would create a
    // scrollbar even when every control fits (by the border thickness).
    const panelStyle = win.getComputedStyle(panel);
    const borders = (parseFloat(panelStyle.borderTopWidth) || 0) + (parseFloat(panelStyle.borderBottomWidth) || 0);
    spacer.style.height = `${Math.max(0, height - borders)}px`; paintScroll();
  }
  function close({restoreFocus = false, discard = false} = {}) {
    if (!panel.hidden && !discard && beforeClose() === false) return false;
    for (const host of hosts.values()) {
      for (const picker of host.querySelectorAll('.colour-field:not(.embedded-colour) > .colour-picker:not([hidden])')) {
        picker.dispatchEvent(new win.KeyboardEvent('keydown', {key:'Escape', bubbles:true, cancelable:true}));
      }
      for (const details of host.querySelectorAll('details[open]')) details.open = false;
      host.hidden = true;
    }
    panel.hidden = true; next.setAttribute('aria-expanded', 'false');
    if (restoreFocus && !next.hidden) next.focus({preventScroll:true});
    return true;
  }
  function open({focus = false} = {}) {
    if (next.hidden) return;
    panel.hidden = false; for (const host of hosts.values()) host.hidden = false;
    next.setAttribute('aria-expanded', 'true'); position();
    if (focus) overflowItems().flatMap(item => [item, ...item.querySelectorAll('button,summary,input,select,[tabindex]')])
      .find(element => !element.disabled && (element.tabIndex >= 0 || (element.matches('summary') && !element.hasAttribute('tabindex'))) && !element.closest('[hidden]') && !element.closest('details:not([open]) > :not(summary)'))?.focus({preventScroll:true});
  }
  const observe = () => mutation.observe(root, {subtree:true, childList:true, attributes:true, attributeFilter:['hidden','class']});
  function update() {
    queued = false;
    if (!row.clientWidth) return;
    updating = true; mutation.disconnect();
    const focused = doc.activeElement, wasOpen = !panel.hidden;
    for (const frame of frames.values()) frame.style.visibility = 'hidden';
    // Measure the originals in their natural, unwrapped row before partitioning.
    for (const item of items) {
      const anchor = homes.get(item);
      if (anchor.nextSibling !== item) move(anchor.parentElement, item, anchor.nextSibling);
      item.classList.remove('toolbar-overflow-item');
      item.style.width = originalWidths.get(item); item.style.removeProperty('visibility'); item.style.removeProperty('left'); item.style.removeProperty('top'); item.style.removeProperty('max-width');
    }
    const style = win.getComputedStyle(row), gap = parseFloat(style.columnGap || style.gap) || 0;
    const padding = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
    const widths = items.map(item => {
      if (!visible(item)) return 0;
      const css = win.getComputedStyle(item);
      return item.getBoundingClientRect().width + (parseFloat(css.marginLeft)||0) + (parseFloat(css.marginRight)||0);
    });
    const wrapperSpace = [...row.querySelectorAll(containers)].reduce((sum, element) => {
      if (!visible(element)) return sum;
      const css = win.getComputedStyle(element);
      return sum + ['paddingLeft','paddingRight','borderLeftWidth','borderRightWidth'].reduce((value, key) => value + (parseFloat(css[key]) || 0), 0);
    }, 0);
    const total = wrapperSpace + widths.reduce((sum, width) => sum + (width ? width + gap : 0), -gap);
    const buttonWidth = next.getBoundingClientRect().width || 25;
    const available = row.clientWidth + (next.hidden ? 0 : buttonWidth + 2) - padding;
    const overflowing = total > available + 1;
    next.hidden = !overflowing;
    let used = wrapperSpace, spill = false;
    for (const [index, item] of items.entries()) {
      const width = widths[index];
      if (overflowing && width && used + width > available - buttonWidth - 2) spill = true;
      if (spill) {
        if (!frames.has(item)) {
          const frame = doc.createElement('div'); frame.className = 'toolbar-overflow-clip';
          hosts.get(homes.get(item).parentElement).append(frame); frames.set(item, frame);
        }
        // A frame may have first overflowed at a wider breakpoint. Restore
        // original DOM/tab order as earlier controls join it after a resize.
        move(hosts.get(homes.get(item).parentElement), frames.get(item));
        move(frames.get(item), item); item.classList.add('toolbar-overflow-item'); item.style.width = `${width}px`;
      }
      else if (width) used += width + gap;
    }
    row.scrollLeft = 0;
    if (!overflowing) close({discard:true});
    else if (wasOpen) position();
    else if (inOverflow(focused)) open();
    if (inOverflow(focused) && !panel.hidden) ensureVisible(focused);
    if (focused && doc.activeElement !== focused && !focused.closest('[hidden]')) focused.focus({preventScroll:true});
    else if (!overflowing && focused === next) items.find(item => item.matches('button:not(:disabled)'))?.focus({preventScroll:true});
    notifyLayout(); updating = false; observe();
  }
  function schedule() {
    if (queued || updating) return;
    queued = true; win.requestAnimationFrame(update);
  }
  // Mouse opening must not discard the canvas text range being formatted.
  for (const type of ['pointerdown', 'mousedown']) next.addEventListener(type, event => event.preventDefault());
  next.addEventListener('click', event => panel.hidden ? open({focus:event.detail === 0}) : close({restoreFocus:true}));
  next.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown') { event.preventDefault(); open({focus:true}); }
  });
  root.addEventListener('keydown', event => {
    if (event.isComposing || event.keyCode === 229 || event.key !== 'Escape' || panel.hidden) return;
    // Nested formatting/colour disclosures get the first Escape.
    if ((event.target.closest('details[open]') || event.target.closest('.colour-picker:not([hidden])')) || !root.contains(event.target)) return;
    event.preventDefault(); event.stopImmediatePropagation(); cancel(event.target); close({restoreFocus:true,discard:true});
  }, true);
  const outside = event => {
    if (!panel.hidden && !inOverflow(event.target) && !panel.contains(event.target) && !next.contains(event.target) && close() === false) {
      event.preventDefault(); event.stopImmediatePropagation();
    }
  };
  doc.addEventListener('pointerdown', outside, true);
  doc.addEventListener('click', outside, true);
  doc.addEventListener('focusin', event => {
    if (inOverflow(event.target)) lastFocus = event.target;
    // Inline formatting restores the canvas selection programmatically. Its
    // editor may retain the disclosure without exempting any outside clicks.
    if (!panel.hidden && !inOverflow(event.target) && !panel.contains(event.target) && !next.contains(event.target) && !retainOnFocus(event.target) && close() === false) lastFocus?.focus({preventScroll:true});
  });
  // Keyboard shortcuts may focus controls housed in the closed disclosure.
  for (const host of hosts.values()) host.addEventListener('focusin', event => {
    if (panel.hidden) open();
    ensureVisible(event.target);
  });
  root.addEventListener('wheel', event => {
    if (!panel.hidden && inOverflow(event.target) && !event.target.closest('.format-popover-panel,.colour-picker,.connector-type-menu') && spacer.offsetHeight > panel.clientHeight) {
      event.preventDefault(); panel.scrollTop += event.deltaY; paintScroll();
    }
  }, {passive:false});
  const resize = new win.ResizeObserver(schedule); resize.observe(row);
  const mutation = new win.MutationObserver(schedule);
  win.addEventListener('resize', schedule);
  update();
  return {update, open, close, reveal(element) { update(); if (inOverflow(element)) { open(); ensureVisible(element); } }};
}
