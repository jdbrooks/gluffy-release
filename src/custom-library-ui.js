import { customLibraries, librariesPersistent, serializeLibraryDraft } from './custom-libraries.js';
import { prepareImageFile } from './libraries.js';

const $ = id => document.getElementById(id);
const copy = value => structuredClone(value);
function element(tag, attrs = {}, text) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  if (text != null) node.textContent = text;
  return node;
}
const button = (text, action, attrs = {}) => {
  const node = element('button', { type: 'button', class: 'button compact', ...attrs }, text);
  node.onclick = action;
  return node;
};
const safeFilename = name => name.replace(/[^a-z0-9 _.-]/gi, '_').slice(0, 100) || 'custom-shapes';

/** Local manager and palette. Image markup is never inserted as HTML. */
export function createCustomLibraryUI({ onInsert, onChange, tell, download }) {
  const dialog = $('custom-libraries-dialog');
  let records = [], draft = null, original = '', busy = false, returnFocus = null;
  const dirty = () => draft && JSON.stringify(draft) !== original;
  function syncBusy() {
    for (const node of dialog.querySelectorAll('button,input')) node.disabled = busy;
    dialog.setAttribute('aria-busy', String(busy));
  }
  async function run(action) {
    if (busy) return;
    busy = true; syncBusy();
    try { await action(); } catch (error) { if (error.code === 'LIBRARY_CONFLICT') { try { await refresh(); } catch { /* Keep the unsaved draft available for export. */ } } tell(error.message || 'Could not update the custom library.'); }
    finally { busy = false; syncBusy(); }
  }
  async function refresh() {
    records = await customLibraries.list({ includeTrash: true });
    const category = $('library-category'), previous = category.value;
    for (const option of category.querySelectorAll('[data-custom-library]')) option.remove();
    for (const record of records.filter(record => !record.trashed)) category.append(element('option', { value: `custom:${record.id}`, 'data-custom-library': record.id }, `${record.name} (custom)`));
    category.value = [...category.options].some(option => option.value === previous) ? previous : 'all';
    renderList(); onChange();
  }
  function discard() {
    if (dirty() && !confirm('Discard unsaved custom-library changes?')) return false;
    draft = null; original = ''; $('custom-library-editor').hidden = true;
    $('custom-library-home').hidden = false;
    return true;
  }
  function renderList() {
    const host = $('custom-library-list'); host.replaceChildren();
    const visible = records.filter(record => $('custom-library-trash').checked ? record.trashed : !record.trashed);
    for (const record of visible) {
      const row = element('div', { class: 'document-row', 'data-library-id': record.id });
      const info = element('div', { class: 'document-info' });
      info.append(element('strong', {}, record.name), element('small', {}, `${record.assets.length} assets${record.trashed ? ' · in trash' : ''}`));
      row.append(info);
      if (record.trashed) row.append(button('Restore', () => run(async () => { await customLibraries.restore(record.id, record.revision); await refresh(); tell('Library restored.'); })));
      else row.append(button('Edit', () => edit(record)), button('Export', () => run(async () => {
        download(new Blob([await customLibraries.exportLibrary(record.id)], { type: 'application/json' }), `${safeFilename(record.name)}.gluffy-library.json`);
      })), button('Trash', () => run(async () => { await customLibraries.trash(record.id, record.revision); await refresh(); tell('Library moved to trash. Existing diagram objects are unchanged.'); })));
      host.append(row);
    }
    if (!visible.length) host.append(element('p', { class: 'field-hint' }, $('custom-library-trash').checked ? 'No trashed libraries.' : 'Create a library, add your own artwork, then save it to reuse in any diagram.'));
    syncBusy();
  }
  function edit(record = null) {
    if (busy || !discard()) return;
    draft = record ? copy(record) : { name: 'My shapes', assets: [] };
    original = JSON.stringify(draft);
    $('custom-library-home').hidden = true; $('custom-library-editor').hidden = false;
    $('custom-library-name').value = draft.name;
    renderAssets(); $('custom-library-name').focus();
  }
  function renderAssets() {
    const host = $('custom-library-assets'); host.replaceChildren();
    if (!draft) return;
    for (const asset of draft.assets) {
      const row = element('div', { class: 'custom-asset-row', 'data-asset-id': asset.id });
      const img = element('img', { src: asset.data, alt: '', width: 60, height: 48 });
      const field = (label, key, type = 'text') => {
        const wrapper = element('label', {}, label), input = element('input', { type, 'aria-label': `${label} for ${asset.name}`, ...(type === 'number' ? { min: 1, max: 20000, step: 'any' } : { maxlength: 120 }) });
        input.value = asset[key]; input.oninput = () => { asset[key] = type === 'number' ? Number(input.value) : input.value; };
        wrapper.append(input); return wrapper;
      };
      row.append(img, field('Name', 'name'), field('Width', 'width', 'number'), field('Height', 'height', 'number'), button('Remove', () => {
        draft.assets = draft.assets.filter(item => item.id !== asset.id); renderAssets(); $('custom-add-assets').focus();
      }, { 'aria-label': `Remove ${asset.name}` }));
      host.append(row);
    }
    if (!draft.assets.length) host.append(element('p', { class: 'field-hint' }, 'Add local SVG, PNG, JPG, GIF or WebP files.'));
    $('custom-asset-count').textContent = `${draft.assets.length} / 50 assets`;
    syncBusy();
  }
  $('manage-custom-libraries').onclick = () => {
    returnFocus = document.activeElement; dialog.showModal();
    $('custom-library-storage').textContent = librariesPersistent
      ? 'Saved only in this browser profile. Export each library for backup or transfer. Document workspace backups do not include custom libraries.'
      : 'Storage is unavailable. Libraries last for this session only. Export each library before closing this tab.';
    run(refresh);
  };
  $('close-custom-libraries').onclick = () => { if (!busy && discard()) dialog.close(); };
  dialog.addEventListener('keydown', event => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); if (draft && !busy) $('save-custom-library').click(); } });
  dialog.addEventListener('cancel', event => { if (busy || !discard()) event.preventDefault(); });
  dialog.addEventListener('close', () => {
    draft = null; original = ''; $('custom-library-editor').hidden = true; $('custom-library-home').hidden = false;
    $('custom-assets-input').value = ''; $('custom-library-import').value = '';
    if (returnFocus?.isConnected) returnFocus.focus();
  });
  $('new-custom-library').onclick = () => edit();
  $('custom-library-trash').onchange = renderList;
  $('custom-library-name').oninput = event => { if (draft) draft.name = event.target.value; };
  $('cancel-custom-library').onclick = () => { if (!busy && discard()) $('new-custom-library').focus(); };
  $('custom-add-assets').onclick = () => $('custom-assets-input').click();
  $('custom-assets-input').onchange = event => {
    const files = [...event.target.files]; event.target.value = '';
    if (!draft || !files.length) return;
    const target = draft;
    run(async () => {
      if (target.assets.length + files.length > 50) throw new Error('A custom library can contain up to 50 assets.');
      if (files.reduce((size, file) => size + file.size, 0) > 16 * 1024 * 1024) throw new Error('Choose no more than 16 MB of images at once.');
      const assets = [];
      for (const file of files) assets.push({ id: crypto.randomUUID(), ...await prepareImageFile(file) });
      if (draft !== target) return;
      if (JSON.stringify([...target.assets, ...assets]).length > 24 * 1024 * 1024) throw new Error('This library exceeds the 24 MB size limit.');
      target.assets.push(...assets); renderAssets(); tell(`${assets.length} image${assets.length === 1 ? '' : 's'} added. Save the library to keep them.`);
    });
  };
  $('export-custom-library-draft').onclick = () => run(async () => {
    download(new Blob([serializeLibraryDraft(draft)], { type: 'application/json' }), `${safeFilename(draft.name)}.gluffy-library.json`);
    tell('Draft export requested. Save the library to update the palette.');
  });
  window.addEventListener('beforeunload', event => { if (dirty() || busy) { event.preventDefault(); event.returnValue = ''; } });
  $('save-custom-library').onclick = () => run(async () => {
    const saved = await customLibraries.save(draft);
    draft = null; original = ''; $('custom-library-editor').hidden = true; $('custom-library-home').hidden = false;
    await refresh(); $('library-category').value = `custom:${saved.id}`; onChange();
    tell(librariesPersistent ? 'Custom library saved in this browser.' : 'Custom library saved for this session. Export it to keep a copy.');
    $('new-custom-library').focus();
  });
  $('import-custom-library').onclick = () => $('custom-library-import').click();
  $('custom-library-import').onchange = event => {
    const file = event.target.files[0]; event.target.value = '';
    if (!file) return;
    run(async () => {
      if (file.size > 24 * 1024 * 1024) throw new Error('Library files must be 24 MB or less.');
      const saved = await customLibraries.importLibrary(await file.text());
      await refresh(); $('library-category').value = `custom:${saved.id}`; onChange(); tell('Library imported as an independent copy.');
    });
  };
  function renderPalette(host, { search, category }) {
    let count = 0;
    for (const record of records.filter(record => !record.trashed)) {
      if (category !== 'all' && category !== `custom:${record.id}`) continue;
      const assets = record.assets.filter(asset => `${asset.name} ${record.name}`.toLowerCase().includes(search));
      if (!assets.length) continue;
      const section = element('section', { class: 'library-section' });
      section.append(element('h3', {}, `${record.name} · custom`));
      const grid = element('div', { class: 'shape-grid' });
      for (const asset of assets) {
        if (count++ >= 100) continue;
        const node = button(asset.name, () => onInsert(copy(asset)), { class: 'shape-button custom-shape-button', draggable: 'true', title: `Add ${asset.name}`, 'aria-label': asset.name, 'data-custom-asset': asset.id });
        node.replaceChildren(element('img', { src: asset.data, alt: '', loading: 'lazy' }), element('span', {}, asset.name));
        node.ondragstart = event => event.dataTransfer.setData('application/x-gluffy-custom-shape', JSON.stringify({ libraryId: record.id, assetId: asset.id }));
        grid.append(node);
      }
      section.append(grid); host.append(section);
    }
    if (count > 100) host.append(element('p', { class: 'field-hint' }, 'Showing 100 custom assets. Narrow your search or choose a library.'));
  }
  function drop(text, where) {
    try {
      if (text.length > 1000) throw new Error('Invalid custom shape drag.');
      const value = JSON.parse(text), record = records.find(record => !record.trashed && record.id === value.libraryId), asset = record?.assets.find(asset => asset.id === value.assetId);
      if (!asset) throw new Error('That custom shape is unavailable. Reopen Custom libraries to refresh.');
      onInsert(copy(asset), where);
    } catch (error) { tell(error.message); }
  }
  const ready = refresh().catch(error => tell(`Custom libraries could not be loaded: ${error.message}`));
  return { ready, renderPalette, drop };
}
