import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorkspace, MemoryStore } from '../src/workspace.js';
import { createDocument, addShape, updateObject } from '../src/document.js';
import { serializeGluffy } from '../src/native-file.js';
function setup(store = new MemoryStore()) {
  let counter = 0;
  return createWorkspace({ store, makeId: () => `test-${++counter}`, now: () => new Date(1700000000000 + counter * 1000).toISOString() });
}
const document = text => { const doc = createDocument(); addShape(doc, 'rect', { text }); doc.unknown = { nested: [42, text] }; return doc; };

test('one list combines saved records and latest working copies; checkpoints deduplicate', async () => {
  const workspace = setup(), first = document('first'), second = document('second');
  await workspace.saveWorkingCopy(first, { id: 'a', name: 'A' });
  await workspace.saveWorkingCopy(second, { id: 'b', name: 'B' });
  let rows = await workspace.listDocuments();
  assert.equal(rows.length, 2); assert.equal(rows[0].hasSavedVersion, false);
  await workspace.saveDocument(first, { id: 'a', name: 'A' });
  await workspace.saveDocument(first, { id: 'a' });
  assert.equal((await workspace.listRevisions('a')).length, 1);
  await workspace.saveWorkingCopy(second, { id: 'a' });
  const loaded = await workspace.loadDocument('a');
  assert.deepEqual(loaded.doc, second); assert.equal(loaded.hasWorkingChanges, true); assert.equal(loaded.hasSavedVersion, true);
  assert.equal((await workspace.listDocuments()).length, 2);
  await workspace.saveDocument(second, { id: 'a' });
  assert.equal((await workspace.listRevisions('a')).length, 2);
  assert.equal((await workspace.loadDocument('a')).hasWorkingChanges, false);
});

test('rename affects working and saved records; duplicate copies latest state independently', async () => {
  const workspace = setup(), first = document('first'), latest = document('latest');
  await workspace.saveDocument(first, { id: 'a', name: 'Original' });
  await workspace.saveWorkingCopy(latest, { id: 'a' });
  await workspace.renameDocument('a', 'Renamed');
  const duplicate = await workspace.duplicateDocument('a');
  assert.notEqual(duplicate.id, 'a'); assert.equal(duplicate.name, 'Renamed copy');
  assert.deepEqual((await workspace.loadDocument(duplicate.id)).doc, latest);
  await workspace.saveDocument(latest, { id: 'a' });
  assert.equal((await workspace.loadDocument('a')).name, 'Renamed');
});

test('restore keeps document identity, immutable history and overwritten working copy', async () => {
  const workspace = setup(), first = document('first'), second = document('second'), working = document('working');
  await workspace.saveDocument(first, { id: 'a' });
  const original = (await workspace.listRevisions('a'))[0];
  await workspace.saveDocument(second, { id: 'a' });
  await workspace.saveWorkingCopy(working, { id: 'a' });
  const restored = await workspace.restoreRevision('a', original.id);
  assert.equal(restored.id, 'a'); assert.deepEqual(restored.doc, first); assert.equal(restored.hasWorkingChanges, false);
  const revisions = await workspace.listRevisions('a');
  assert.equal(revisions.length, 4); assert.equal(revisions.filter(r => r.isCurrent).length, 1);
  assert.equal(revisions.find(r => r.isCurrent).kind, 'restore');
  assert.deepEqual((await workspace.loadRevision('a', revisions.find(r => r.kind === 'recovery').id)).doc, working);
  assert.deepEqual((await workspace.loadRevision('a', original.id)).doc, first);
  await assert.rejects(workspace.restoreRevision('other', original.id), /does not belong/);
});

test('existing native records including previously removed rows remain visible and untouched', async () => {
  const store = new MemoryStore(), first = document('saved'), working = document('working'), date = '2026-01-01T00:00:00.000Z';
  const saved = { id: 'existing', name: 'Existing', json: serializeGluffy(first), createdAt: date, updatedAt: date, folder: 'Old folder', trashed: true };
  await store.batch([{ table: 'documents', value: saved }, { table: 'drafts', value: { ...saved, json: serializeGluffy(working) } }]);
  const workspace = setup(store);
  assert.equal((await workspace.listDocuments())[0].previousTrash, true);
  assert.deepEqual((await workspace.loadDocument('existing')).doc, working);
  assert.deepEqual(await store.get('documents', 'existing'), saved);
  await workspace.saveDocument(working, { id: 'existing' });
  assert.equal((await workspace.loadDocument('existing')).previousTrash, false);
  assert.equal((await workspace.listRevisions('existing')).length, 2);
});

test('native backup round trip preserves complete documents, working copies and revisions', async () => {
  const workspace = setup(), first = document('first'), working = document('working');
  await workspace.saveDocument(first, { id: 'a' });
  await workspace.saveWorkingCopy(working, { id: 'a' });
  await workspace.saveWorkingCopy(first, { id: 'b' });
  const backup = await workspace.exportWorkspace();
  const imported = await workspace.importWorkspace(backup);
  assert.deepEqual(imported, { documents: 1, workingCopies: 2, revisions: 1 });
  assert.equal((await workspace.listDocuments()).length, 4);
  assert.deepEqual((await workspace.loadDocument('a')).doc, working);
  const fresh = setup(); await fresh.importWorkspace(backup);
  const row = (await fresh.listDocuments()).find(r => r.hasSavedVersion);
  assert.deepEqual((await fresh.loadDocument(row.id)).doc, working);
  assert.deepEqual((await fresh.loadRevision(row.id, (await fresh.listRevisions(row.id))[0].id)).doc, first);
});

test('old backup versions, malformed records and duplicate IDs fail before mutation', async () => {
  const workspace = setup(); await workspace.saveDocument(document('safe'), { id: 'safe' });
  const text = await workspace.exportWorkspace();
  for (const mutate of [b => b.version = 1, b => b.documents.push(b.documents[0]), b => b.revisions[0].documentId = 'missing', b => b.drafts.push({ id: 'bad', json: '{bad' })]) {
    const backup = JSON.parse(text); mutate(backup);
    await assert.rejects(workspace.importWorkspace(JSON.stringify(backup)));
    const after = JSON.parse(await workspace.exportWorkspace()), before = JSON.parse(text);
    for (const table of ['documents', 'drafts', 'revisions']) assert.deepEqual(after[table], before[table]);
  }
});

test('delayed writes snapshot invocation state and reads wait for queued operations', async () => {
  const store = new MemoryStore(), batch = store.batch.bind(store);
  let release; const gate = new Promise(resolve => release = resolve);
  store.batch = async changes => { await gate; return batch(changes); };
  const workspace = setup(store), doc = createDocument(), shape = addShape(doc, 'text', { text: 'before' });
  const pending = workspace.saveWorkingCopy(doc, { id: 'a' });
  updateObject(doc, shape, { text: 'after' });
  const read = workspace.loadDocument('a'); release(); await pending;
  assert.match(JSON.stringify((await read).doc), /before/);
  assert.doesNotMatch(JSON.stringify((await read).doc), /after/);
});

test('failed save and restore leave saved state, working copy and revision history unchanged', async () => {
  const store = new MemoryStore(), workspace = setup(store);
  await workspace.saveDocument(document('first'), { id: 'a' });
  const revision = (await workspace.listRevisions('a'))[0];
  await workspace.saveWorkingCopy(document('working'), { id: 'a' });
  const before = await workspace.exportWorkspace(), batch = store.batch.bind(store);
  store.batch = async () => { throw new Error('Quota exceeded'); };
  await assert.rejects(workspace.saveDocument(document('new'), { id: 'a' }), /Quota/);
  await assert.rejects(workspace.restoreRevision('a', revision.id), /Quota/);
  // The clock advances on generated revision IDs, so compare persisted tables.
  const after = JSON.parse(await workspace.exportWorkspace()), original = JSON.parse(before);
  for (const table of ['documents', 'drafts', 'revisions']) assert.deepEqual(after[table], original[table]);
  store.batch = batch;
  await workspace.saveDocument(document('new'), { id: 'a' });
  assert.equal((await workspace.loadDocument('a')).hasWorkingChanges, false);
});

test('backup preserves the current restored revision when contents repeat', async () => {
  const workspace = setup(), first = document('first');
  await workspace.saveDocument(first, { id: 'a' });
  const original = (await workspace.listRevisions('a'))[0];
  await workspace.saveDocument(document('second'), { id: 'a' });
  await workspace.restoreRevision('a', original.id);
  const backup = await workspace.exportWorkspace(), fresh = setup();
  await fresh.importWorkspace(backup);
  const row = (await fresh.listDocuments())[0], revisions = await fresh.listRevisions(row.id);
  assert.equal(revisions.filter(record => record.isCurrent).length, 1);
  assert.equal(revisions.find(record => record.isCurrent).kind, 'restore');
  assert.equal(row.savedAt, (await workspace.loadDocument('a')).savedAt);
});

test('title-only edits have working changes and create named checkpoints', async () => {
  const workspace = setup(), doc = document('same');
  await workspace.saveDocument(doc, { id: 'a', name: 'First' });
  await workspace.saveWorkingCopy(doc, { id: 'a', name: 'Second' });
  assert.equal((await workspace.loadDocument('a')).hasWorkingChanges, true);
  await workspace.saveDocument(doc, { id: 'a', name: 'Second' });
  assert.equal((await workspace.listRevisions('a')).length, 2);
  await workspace.renameDocument('a', 'Third');
  await workspace.saveDocument(doc, { id: 'a' });
  const revisions = await workspace.listRevisions('a');
  assert.equal(revisions.length, 3); assert.equal(revisions.find(r => r.isCurrent).name, 'Third');
});

test('identical save preserves savedAt and does not checkpoint, including after rename', async () => {
  let tick = 0;
  const workspace = createWorkspace({ now: () => new Date(1700000000000 + ++tick * 1000).toISOString() });
  const doc = document('same'), initial = await workspace.saveDocument(doc, { id: 'a', name: 'First' });
  const repeated = await workspace.saveDocument(doc, { id: 'a', name: 'First' });
  assert.equal(repeated.savedAt, initial.savedAt);
  assert.equal((await workspace.listRevisions('a')).length, 1);
  await workspace.renameDocument('a', 'Second');
  const renamed = await workspace.saveDocument(doc, { id: 'a' });
  assert.notEqual(renamed.savedAt, initial.savedAt);
  assert.equal((await workspace.saveDocument(doc, { id: 'a' })).savedAt, renamed.savedAt);
  assert.equal((await workspace.listRevisions('a')).length, 2);
});

test('stale manual save preserves a different working copy as one recoverable revision', async () => {
  const workspace = setup(), original = document('saved'), working = document('newer working');
  await workspace.saveDocument(original, { id: 'a', name: 'Saved' });
  await workspace.saveWorkingCopy(working, { id: 'a', name: 'Working' });
  await workspace.saveDocument(original, { id: 'a', name: 'Saved' });
  let revisions = await workspace.listRevisions('a');
  const recovery = revisions.find(r => r.kind === 'recovery');
  assert.deepEqual((await workspace.loadRevision('a', recovery.id)).doc, working);
  assert.equal(revisions.find(r => r.isCurrent).name, 'Saved');
  await workspace.saveWorkingCopy(working, { id: 'a', name: 'Working' });
  await workspace.saveDocument(original, { id: 'a', name: 'Saved' });
  revisions = await workspace.listRevisions('a');
  assert.equal(revisions.length, 2); assert.equal(revisions.filter(r => r.kind === 'recovery').length, 1);
});

test('unchanged saved state requires no recovery write even when storage is full', async () => {
  const store = new MemoryStore(), workspace = setup(store), doc = document('saved');
  const saved = await workspace.saveDocument(doc, { id: 'a', name: 'Saved' });
  store.batch = async () => { throw new Error('Quota exceeded'); };
  const unchanged = await workspace.saveWorkingCopy(doc, { id: 'a', name: 'Saved' });
  assert.equal(unchanged.hasWorkingChanges, false);
  assert.equal(unchanged.updatedAt, saved.updatedAt);
  assert.deepEqual(await store.all('drafts'), []);
  assert.deepEqual((await workspace.loadDocument('a')).doc, doc);
});

test('identical working copy preserves its timestamp and needs no storage write', async () => {
  const store = new MemoryStore(); let tick = 0;
  const workspace = createWorkspace({ store, now: () => new Date(1700000000000 + ++tick * 1000).toISOString() });
  const doc = document('working');
  const initial = await workspace.saveWorkingCopy(doc, { id: 'a', name: 'Working' });
  store.batch = async () => { throw new Error('Quota exceeded'); };
  const repeated = await workspace.saveWorkingCopy(doc, { id: 'a', name: 'Working' });
  assert.equal(repeated.updatedAt, initial.updatedAt);
  assert.equal(repeated.hasWorkingChanges, true);
  assert.deepEqual((await workspace.loadDocument('a')).doc, doc);
});

test('undo back to saved removes stale working copy without creating a revision', async () => {
  const store = new MemoryStore(), workspace = setup(store), saved = document('saved');
  await workspace.saveDocument(saved, { id: 'a', name: 'Saved' });
  await workspace.saveWorkingCopy(document('changed'), { id: 'a', name: 'Saved' });
  assert.equal((await workspace.loadDocument('a')).hasWorkingChanges, true);
  const reverted = await workspace.saveWorkingCopy(saved, { id: 'a', name: 'Saved' });
  assert.equal(reverted.hasWorkingChanges, false);
  assert.deepEqual(await store.all('drafts'), []);
  assert.equal((await workspace.listRevisions('a')).length, 1);
  assert.deepEqual((await createWorkspace({ store }).loadDocument('a')).doc, saved);
});

test('delete removes the selected saved document, working copy and revisions only; backup still restores them', async () => {
  const store = new MemoryStore(), workspace = setup(store), first = document('first'), latest = document('latest');
  await workspace.saveDocument(first, { id: 'delete', name: 'Delete me' });
  await workspace.saveDocument(latest, { id: 'delete' });
  await workspace.saveWorkingCopy(document('working'), { id: 'delete' });
  await workspace.saveDocument(first, { id: 'keep', name: 'Keep me' });
  const backup = await workspace.exportWorkspace(), before = (await store.all('revisions')).filter(record => record.documentId === 'keep');
  await workspace.deleteDocument('delete');
  await assert.rejects(workspace.loadDocument('delete'), /no longer exists/);
  assert.deepEqual(await workspace.listRevisions('delete'), []);
  assert.equal(await store.get('drafts', 'delete'), undefined);
  assert.deepEqual((await store.all('revisions')).filter(record => record.documentId === 'keep'), before);
  assert.deepEqual((await workspace.listDocuments()).map(record => record.id), ['keep']);
  const recovered = setup(); await recovered.importWorkspace(backup);
  const row = (await recovered.listDocuments()).find(record => record.name === 'Delete me');
  assert.deepEqual((await recovered.loadDocument(row.id)).doc, document('working'));
  assert.equal((await recovered.listRevisions(row.id)).length, 2);
});

test('delete a working-only document without a checkpoint and reject delayed saves that would recreate it', async () => {
  const store = new MemoryStore(), workspace = setup(store), doc = document('working');
  await workspace.saveWorkingCopy(doc, { id: 'working' });
  const saving = workspace.saveWorkingCopy(document('newer'), { id: 'working' });
  const deleting = workspace.deleteDocument('working');
  const lateWorking = assert.rejects(workspace.saveWorkingCopy(doc, { id: 'working' }), /deleted/);
  const lateRevision = assert.rejects(workspace.saveDocument(doc, { id: 'working' }), /deleted/);
  await Promise.all([saving, deleting, lateWorking, lateRevision]);
  assert.deepEqual(await workspace.listDocuments(), []);
  assert.deepEqual(await store.all('revisions'), []);
  await assert.rejects(workspace.deleteDocument('working'), /no longer exists/);
});

test('delete needs no quota-increasing writes and failures leave a retryable document', async () => {
  const store = new MemoryStore(), workspace = setup(store), doc = document('saved');
  await workspace.saveDocument(doc, { id: 'a' });
  await workspace.saveWorkingCopy(document('working'), { id: 'a' });
  const before = await workspace.exportWorkspace(), batch = store.batch.bind(store);
  store.batch = async () => { throw new Error('Synthetic storage failure'); };
  await assert.rejects(workspace.deleteDocument('a'), /Synthetic storage failure/);
  assert.deepEqual(JSON.parse(await workspace.exportWorkspace()), JSON.parse(before));
  store.batch = async changes => { assert.ok(changes.every(change => change.delete), 'Deletion only releases storage'); return batch(changes); };
  await workspace.deleteDocument('a');
  assert.deepEqual(await workspace.listDocuments(), []);
});
