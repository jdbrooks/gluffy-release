const commandTitles = new WeakMap();

/** Shared contextual command state. Opening a control never edits the document. */
export function syncSelectionCommands(root, list, { readOnly, hasStyle = false, canFit = () => false } = {}) {
  const editable = list.length > 0 && list.every(object => !readOnly(object));
  const sameParent = list.every(object => object.parentId === list[0]?.parentId && object.raw?.layerId === list[0]?.raw?.layerId);
  const shapes = editable && list.every(object => object.kind !== 'line');
  const reasons = {
    group: editable && list.length >= 2 && sameParent ? '' : 'Select two or more editable objects in the same parent and layer.',
    ungroup: editable && list.every(object => object.kind === 'group' && object.raw?.gluffy?.group) ? '' : 'Select a supported editable group. Detach group connections before ungrouping.',
    'copy-style': list.length === 1 && !readOnly(list[0]) ? '' : 'Select one editable object to copy its style.',
    'paste-style': editable && hasStyle ? '' : hasStyle ? 'Select editable objects to paste the style.' : 'Copy an object style first.',
    'fit-text': editable && list.every(canFit) ? '' : 'Select labelled shapes or text. Lines, images, groups and data containers cannot fit to text.',
    'swap-line-ends': editable && list.length === 1 && list[0].kind === 'line' ? '' : 'Select one editable connector.',
  };
  for (const button of root.querySelectorAll('[data-command]')) {
    const command = button.dataset.command;
    let reason = reasons[command];
    if (command.startsWith('align-')) reason = editable && list.length >= 2 ? '' : 'Select at least two editable objects to align.';
    if (command.startsWith('distribute-')) reason = editable && list.length >= 3 ? '' : 'Select at least three editable objects to distribute.';
    if (command.startsWith('match-')) reason = shapes && list.length >= 2 ? '' : 'Select at least two editable shapes. The first selected shape is the reference.';
    if (['front','back','forward','backward','duplicate','delete'].includes(command)) reason = editable ? '' : 'Select editable objects. Locked and unsupported objects stay unchanged.';
    if (reason !== undefined) {
      // Remember the action label before a disabled-state explanation replaces it.
      // Icon-only buttons have no meaningful textContent to restore on selection.
      if (!commandTitles.has(button)) commandTitles.set(button, button.title || button.getAttribute('aria-label') || button.textContent.trim());
      button.disabled = !!reason;
      button.title = reason || commandTitles.get(button);
    }
  }
  const hint = root.querySelector('#arrange-hint');
  hint.textContent = !list.length ? 'Select objects to arrange.' : !editable ? 'Locked or unsupported objects cannot be arranged.' : list.length < 2 ? 'Select two objects to align or match size; three to distribute.' : list.length < 3 ? 'Align and match size are available. Select three objects to distribute.' : 'Align, distribute and match size are available.';
}
