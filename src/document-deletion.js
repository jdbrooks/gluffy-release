/** Explicit, cancel-first confirmation. Merely showing this dialog never writes storage. */
export function createDocumentDeletionDialog({ remove, fallbackFocus }) {
  const dialog = document.createElement('dialog');
  dialog.id = 'delete-document-dialog';
  dialog.setAttribute('role', 'alertdialog');
  dialog.setAttribute('aria-labelledby', 'delete-document-heading');
  dialog.setAttribute('aria-describedby', 'delete-document-description');
  dialog.innerHTML = `<header><h2 id="delete-document-heading">Delete local document?</h2><button type="button" class="dialog-close" aria-label="Cancel deletion">×</button></header>
    <p id="delete-document-description"></p>
    <p class="field-hint">This cannot be undone. Downloaded files and workspace backups are not affected. Close other tabs editing this document before deleting it.</p>
    <p class="delete-document-error" role="alert" hidden></p>
    <footer class="document-delete-actions"><button type="button" class="button" id="cancel-document-delete" autofocus>Cancel</button><button type="button" class="button danger" id="confirm-document-delete">Delete permanently</button></footer>`;
  document.body.append(dialog);
  const cancel = dialog.querySelector('#cancel-document-delete'), confirm = dialog.querySelector('#confirm-document-delete');
  const close = dialog.querySelector('.dialog-close'), description = dialog.querySelector('#delete-document-description'), error = dialog.querySelector('[role="alert"]');
  let pending = null, busy = false, opener = null, completed = false;
  const dismiss = () => { if (!busy && dialog.open) dialog.close(); };
  cancel.onclick = close.onclick = dismiss;
  dialog.addEventListener('cancel', event => { event.preventDefault(); dismiss(); });
  dialog.addEventListener('close', () => {
    const resolve = pending?.resolve; pending = null;
    (opener?.isConnected && !opener.disabled ? opener : fallbackFocus())?.focus({ preventScroll: true });
    resolve?.(completed);
  });
  confirm.onclick = async () => {
    if (busy || !pending || !dialog.open) return;
    busy = true; error.hidden = true;
    for (const button of [cancel, confirm, close]) button.disabled = true;
    confirm.textContent = 'Deleting…';
    try { await remove(pending.item); completed = true; dialog.close(); }
    catch (reason) { error.textContent = `Document not deleted. ${reason?.message || 'Please try again.'}`; error.hidden = false; }
    finally {
      busy = false; for (const button of [cancel, confirm, close]) button.disabled = false;
      confirm.textContent = 'Delete permanently';
      if (dialog.open) cancel.focus({ preventScroll: true });
    }
  };
  return {
    show(item) {
      if (pending) return Promise.resolve(false);
      opener = document.activeElement; completed = false; error.hidden = true;
      description.textContent = `Permanently delete “${item.name || 'Untitled diagram'}” from this browser, including its working copy and all saved revisions?`;
      const result = new Promise(resolve => { pending = { item, resolve }; });
      dialog.showModal(); cancel.focus({ preventScroll: true });
      return result;
    },
    cancel: dismiss,
  };
}
