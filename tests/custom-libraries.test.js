import test from 'node:test';
import assert from 'node:assert/strict';
import { createCustomLibraries, MemoryLibraryStore, IndexedDBLibraryStore, serializeLibraryDraft } from '../src/custom-libraries.js';

const data = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
const asset = (id = 'image-1') => ({ id, name: 'Sample', data, width: 1, height: 1 });
function setup(store = new MemoryLibraryStore(), prefix = 'lib') {
  let counter = 0;
  return createCustomLibraries({ store, makeId: () => `${prefix}-${++counter}`, now: () => '2026-11-04T09:00:00.000Z' });
}
const save = api => api.save({ name: 'Local images', assets: [asset()] });

test('named libraries survive API instances; lists and loads are detached copies', async () => {
  const store = new MemoryLibraryStore(), api = setup(store);
  const input = { name: '  Local images  ', assets: [asset()], ignored: 'discard me' };
  input.assets[0].ignored = 'discard me too';
  const pending = api.save(input);
  input.assets[0].name = 'mutated'; input.name = 'mutated';
  const record = await pending;
  assert.equal(record.name, 'Local images');
  assert.equal(record.assets[0].name, 'Sample');
  assert.equal(record.revision, 1);
  assert.equal(record.ignored, undefined);
  assert.equal(record.assets[0].ignored, undefined);
  record.assets[0].name = 'mutated result';
  const reader = setup(store);
  const listed = await reader.list(); listed[0].assets[0].data = 'bad';
  assert.equal((await reader.load(record.id)).assets[0].data, data);
  assert.equal((await reader.load(record.id)).assets[0].name, 'Sample');
});

test('save, trash and restore require current revisions and retain images', async () => {
  const api = setup(), original = await save(api);
  await assert.rejects(api.save({ ...original, revision: undefined }), { code: 'LIBRARY_CONFLICT' });
  const edited = await api.save({ ...original, name: 'Renamed' });
  assert.equal(edited.revision, 2);
  await assert.rejects(api.save(original), { code: 'LIBRARY_CONFLICT' });
  await assert.rejects(api.trash(original.id, original.revision), { code: 'LIBRARY_CONFLICT' });
  const trashed = await api.trash(edited.id, edited.revision);
  assert.equal((await api.list()).length, 0);
  assert.equal((await api.list({ includeTrash: true })).length, 1);
  await assert.rejects(api.save(trashed), /Restore/);
  await assert.rejects(api.restore(trashed.id, 2), { code: 'LIBRARY_CONFLICT' });
  const restored = await api.restore(trashed.id, trashed.revision);
  assert.equal(restored.revision, 4);
  assert.equal(restored.trashed, false);
  assert.deepEqual(restored.assets, original.assets);
});

test('atomic compare-and-save rejects concurrent edits from separate API instances', async () => {
  const store = new MemoryLibraryStore(), api = setup(store), other = setup(store, 'other');
  const record = await save(api);
  const results = await Promise.allSettled([api.save({ ...record, name: 'One' }), other.save({ ...record, name: 'Two' })]);
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(results.find(result => result.status === 'rejected').reason.code, 'LIBRARY_CONFLICT');
  assert.equal((await api.load(record.id)).revision, 2);
});

test('failed storage writes preserve previous state and do not poison the queue', async () => {
  class FailingStore extends MemoryLibraryStore {
    async save(record, expected) { if (this.fail) throw new DOMException('Full', 'QuotaExceededError'); return super.save(record, expected); }
  }
  const store = new FailingStore(), api = setup(store), original = await save(api);
  store.fail = true;
  await assert.rejects(api.save({ ...original, name: 'Lost' }), { code: 'LIBRARY_QUOTA' });
  assert.deepEqual(await api.load(original.id), original);
  store.fail = false;
  assert.equal((await api.save({ ...original, name: 'Kept' })).name, 'Kept');
});

test('invalid assets, remote URLs, spoofed MIME and unsafe SVG never reach storage', async () => {
  const api = setup();
  const invalid = [
    { ...asset(), data: 'https://example.com/image.png' },
    { ...asset(), data: 'data:image/png;base64,PHNjcmlwdD4=' },
    { ...asset(), data: 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>').toString('base64') },
    { ...asset(), data: 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><image href="https://example.com/a"/></svg>').toString('base64') },
    { ...asset(), width: 0 }, { ...asset(), width: Infinity }, { ...asset(), height: 20001 },
    { ...asset(), id: '../bad' }, { ...asset(), id: '' }, { ...asset(), name: '' }, { ...asset(), name: 'x'.repeat(121) },
  ];
  for (const value of invalid) await assert.rejects(api.save({ name: 'Bad', assets: [value] }));
  await assert.rejects(api.save({ name: 'Bad', assets: [asset(), asset()] }), /unique/);
  await assert.rejects(api.save({ name: 'Bad', assets: Array.from({ length: 51 }, (_, i) => asset(`a-${i}`)) }), /50/);
  for (const name of ['', 'x'.repeat(121), 'control\u0000', null]) await assert.rejects(api.save({ name, assets: [] }));
  assert.deepEqual(await api.list(), []);
});

test('exports import independently, discard unknown fields and never overwrite source', async () => {
  const api = setup(), source = await save(api);
  const text = await api.exportLibrary(source.id), payload = JSON.parse(text);
  payload.library.assets[0].unknown = 'discard'; payload.library.unknown = 'discard';
  const imported = await api.importLibrary(JSON.stringify(payload));
  assert.notEqual(imported.id, source.id);
  assert.notEqual(imported.assets[0].id, source.assets[0].id);
  assert.equal(imported.assets[0].data, data);
  assert.equal(imported.assets[0].unknown, undefined);
  await api.save({ ...imported, name: 'Independent' });
  assert.deepEqual(await api.load(source.id), source);
  assert.equal((await api.list()).length, 2);
});

test('malformed and oversized imports reject atomically', async () => {
  const api = setup(), source = await save(api), payload = JSON.parse(await api.exportLibrary(source.id));
  for (const text of ['', '{', 'null', '{}', '[]', JSON.stringify({ ...payload, version: 2 }), ' '.repeat(24 * 1024 * 1024 + 1)]) await assert.rejects(api.importLibrary(text));
  payload.library.assets.push(asset());
  await assert.rejects(api.importLibrary(JSON.stringify(payload)), /unique/);
  assert.equal((await api.list()).length, 1);
});

test('new ID collisions never overwrite an existing or exported source library', async () => {
  const store = new MemoryLibraryStore(), api = setup(store), source = await save(api);
  const colliding = createCustomLibraries({ store, makeId: () => source.id });
  await assert.rejects(save(colliding), { code: 'LIBRARY_CONFLICT' });
  const target = createCustomLibraries({ makeId: () => source.id });
  const payload = JSON.parse(await api.exportLibrary(source.id)); payload.library.assets = [];
  await assert.rejects(target.importLibrary(JSON.stringify(payload)), /independent library ID/);
  assert.deepEqual(await api.load(source.id), source);
});

// A transaction-level IndexedDB double: readwrite transactions queue behind each
// other, while writes remain tentative until completion. This catches adapters
// that read revisions in a separate transaction or resolve before commit.
function indexedDBDouble() {
  const records = new Map(); let tail = Promise.resolve();
  const database = {
    objectStoreNames: { contains: () => true }, close() {},
    transaction(_name, mode) {
      let activate; const started = new Promise(resolve => { activate = resolve; });
      let complete; const finished = new Promise(resolve => { complete = resolve; });
      const pending = []; let active = false, ended = false;
      let snapshot;
      const transaction = {
        error: null,
        abort() { if (ended) return; ended = true; queueMicrotask(() => { transaction.onabort?.(); complete(); }); },
        objectStore() { return {
          get(id) { return request(() => structuredClone(snapshot.get(id))); },
          getAll() { return request(() => structuredClone([...snapshot.values()])); },
          put(value) { return request(() => { if (factory.fail) throw new DOMException('Full', 'QuotaExceededError'); snapshot.set(value.id, structuredClone(value)); return value.id; }); },
        }; },
      };
      function request(operation) {
        const result = {};
        pending.push(() => {
          try { result.result = operation(); result.onsuccess?.(); }
          catch (cause) { result.error = cause; transaction.error = cause; result.onerror?.(); transaction.abort(); }
        });
        if (active) queueMicrotask(pump);
        return result;
      }
      function pump() {
        if (ended) return;
        const operation = pending.shift();
        if (operation) { operation(); queueMicrotask(pump); return; }
        ended = true;
        if (mode === 'readwrite') { records.clear(); for (const [id, record] of snapshot) records.set(id, record); }
        transaction.oncomplete?.(); complete();
      }
      started.then(() => { snapshot = new Map(records); active = true; pump(); });
      tail.then(activate); tail = finished;
      return transaction;
    },
  };
  const factory = { fail: false, open(name, version) {
    assert.equal(name, 'gluffy-custom-libraries-v1'); assert.equal(version, 1);
    const request = { result: database }; queueMicrotask(() => request.onsuccess?.()); return request;
  } };
  return factory;
}

test('IndexedDB transactions prevent cross-instance stale writes and roll back quota failures', async () => {
  const factory = indexedDBDouble(), first = setup(new IndexedDBLibraryStore(factory)), second = setup(new IndexedDBLibraryStore(factory), 'other');
  const source = await save(first);
  const result = await Promise.allSettled([first.save({ ...source, name: 'One' }), second.save({ ...source, name: 'Two' })]);
  assert.equal(result.filter(item => item.status === 'fulfilled').length, 1);
  assert.equal(result.find(item => item.status === 'rejected').reason.code, 'LIBRARY_CONFLICT');
  const previous = await first.load(source.id);
  factory.fail = true;
  await assert.rejects(first.save({ ...previous, name: 'Not committed' }), { code: 'LIBRARY_QUOTA' });
  assert.deepEqual(await second.load(source.id), previous);
});

test('aggregate image size limit rejects oversized libraries without a partial write', async () => {
  const api = setup();
  // Valid PNG signature with synthetic padding, still below the per-image limit.
  const bytes = Buffer.alloc(7 * 1024 * 1024);
  Buffer.from(data.split(',')[1], 'base64').copy(bytes);
  const large = 'data:image/png;base64,' + bytes.toString('base64');
  const assets = Array.from({ length: 3 }, (_, i) => ({ ...asset(`large-${i}`), data: large }));
  await assert.rejects(api.save({ name: 'Too large', assets }), /24 MB/);
  assert.deepEqual(await api.list(), []);
});

test('queued writes snapshot assets immediately and rejected writes do not overwrite newer data', async () => {
  const api = setup(), source = await save(api);
  const edit = { ...source, assets: [asset()], name: 'First queued' };
  const first = api.save(edit), second = api.save({ ...source, name: 'Stale queued' });
  edit.assets[0].name = 'Changed after save';
  await first;
  await assert.rejects(second, { code: 'LIBRARY_CONFLICT' });
  const record = await api.load(source.id);
  assert.equal(record.name, 'First queued');
  assert.equal(record.assets[0].name, 'Sample');
});

test('empty libraries can be created, exported, imported and edited', async () => {
  const api = setup(), empty = await api.save({ name: 'Empty', assets: [] });
  const imported = await api.importLibrary(await api.exportLibrary(empty.id));
  assert.notEqual(imported.id, empty.id);
  const populated = await api.save({ ...imported, assets: [asset()] });
  assert.equal(populated.assets.length, 1);
  assert.equal((await api.load(empty.id)).assets.length, 0);
});


test('unsaved valid drafts export without storage and import as independent libraries', async () => {
  const api = setup();
  const input = { name: 'Unsaved draft', assets: [asset()], revision: 'ignored', createdAt: 'ignored' };
  const text = serializeLibraryDraft(input), payload = JSON.parse(text);
  assert.equal(payload.format, 'gluffy-library');
  assert.equal(payload.version, 1);
  assert.match(payload.library.id, /^[a-f0-9-]{36}$/);
  assert.equal(payload.library.revision, undefined);
  assert.equal(payload.library.createdAt, undefined);
  assert.deepEqual(await api.list(), []);
  const imported = await api.importLibrary(text);
  assert.equal(imported.name, input.name);
  assert.equal(imported.assets[0].data, data);
  assert.notEqual(imported.id, payload.library.id);
  assert.notEqual(imported.assets[0].id, input.assets[0].id);
  assert.equal(JSON.parse(serializeLibraryDraft({ ...input, id: 'existing-library' })).library.id, 'existing-library');
  assert.equal(await api.exportLibrary(imported.id), serializeLibraryDraft(imported));
});

test('draft export rejects malicious assets and malformed IDs without storing anything', async () => {
  const api = setup();
  assert.throws(() => serializeLibraryDraft({ name: 'Unsafe', assets: [{ ...asset(), data: 'https://example.com/image.png' }] }), /safe embedded/);
  assert.throws(() => serializeLibraryDraft({ id: '../invalid', name: 'Unsafe', assets: [] }), /Invalid/);
  assert.throws(() => serializeLibraryDraft({ name: 'Unsafe', assets: [asset(), asset()] }), /unique/);
  assert.deepEqual(await api.list(), []);
});


test('imported JSON rejects oversized and truncated raster image dimensions atomically', async () => {
  const api = setup(), source = await save(api);
  const payload = JSON.parse(await api.exportLibrary(source.id));
  const oversized = Buffer.from(data.split(',')[1], 'base64');
  oversized.writeUInt32BE(20001, 16);
  const tooManyPixels = Buffer.from(data.split(',')[1], 'base64');
  tooManyPixels.writeUInt32BE(10000, 16); tooManyPixels.writeUInt32BE(10000, 20);
  const invalid = [
    'data:image/png;base64,' + oversized.toString('base64'),
    'data:image/png;base64,' + tooManyPixels.toString('base64'),
    'data:image/png;base64,' + Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).toString('base64'),
    'data:image/gif;base64,' + Buffer.from('GIF89a').toString('base64'),
    'data:image/jpeg;base64,' + Buffer.from([255, 216, 255]).toString('base64'),
    'data:image/webp;base64,' + Buffer.from('RIFF0000WEBP').toString('base64'),
  ];
  for (const image of invalid) {
    payload.library.assets[0].data = image;
    await assert.rejects(api.importLibrary(JSON.stringify(payload)), /safe embedded/);
  }
  assert.equal((await api.list()).length, 1);
  assert.deepEqual(await api.load(source.id), source);
});
