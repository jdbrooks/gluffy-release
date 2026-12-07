import test from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import { createWorkspace, IndexedDBStore } from '../src/workspace.js';
import { createDocument, addShape } from '../src/document.js';
import { serializeGluffy } from '../src/native-file.js';
const document = text => { const doc = createDocument(); addShape(doc, 'rect', { text }); doc.unknown = { nested: [text, 42] }; return doc; };
const tables = async store => Object.fromEntries(await Promise.all(['documents', 'drafts', 'revisions'].map(async table => [table, await store.all(table)])));

test('native IndexedDB keeps existing database and records through reopen', async () => {
  const factory = new IDBFactory(), store = new IndexedDBStore(factory);
  assert.equal((await store.ready).name, 'gluffy-workspace-native-v1');
  const date = '2026-01-01T00:00:00.000Z', saved = document('saved'), working = document('working');
  const record = { id: 'existing', name: 'Existing', json: serializeGluffy(saved), createdAt: date, updatedAt: date, trashed: true, folder: 'Old folder' };
  await store.batch([{ table: 'documents', value: record }, { table: 'drafts', value: { ...record, json: serializeGluffy(working) } }, { table: 'revisions', value: { ...record, id: 'revision', documentId: 'existing' } }]);
  const before = await tables(store);
  (await store.ready).close();
  const reopened = new IndexedDBStore(factory), workspace = createWorkspace({ store: reopened });
  assert.deepEqual(await tables(reopened), before);
  const rows = await workspace.listDocuments();
  assert.equal(rows.length, 1); assert.equal(rows[0].previousTrash, true); assert.equal(rows[0].hasWorkingChanges, true);
  assert.deepEqual((await workspace.loadDocument('existing')).doc, working);
  assert.deepEqual((await workspace.loadRevision('existing', 'revision')).doc, saved);
  assert.deepEqual(await tables(reopened), before);
  (await reopened.ready).close();
});

test('transaction abort after puts rolls back saved record, recovery deletion and revisions', async () => {
  const factory = new IDBFactory(), store = new IndexedDBStore(factory), workspace = createWorkspace({ store });
  await workspace.saveDocument(document('first'), { id: 'a' });
  await workspace.saveWorkingCopy(document('working'), { id: 'a' });
  const before = await tables(store), database = await store.ready, transaction = database.transaction.bind(database);
  database.transaction = (...args) => {
    const tx = transaction(...args);
    if (args[1] === 'readwrite') queueMicrotask(() => tx.abort());
    return tx;
  };
  await assert.rejects(workspace.saveDocument(document('new'), { id: 'a' }), /interrupted|save locally/);
  assert.deepEqual(await tables(store), before);
  const revision = (await workspace.listRevisions('a'))[0];
  await assert.rejects(workspace.restoreRevision('a', revision.id), /interrupted|save locally/);
  assert.deepEqual(await tables(store), before);
  database.transaction = transaction;
  const restored = await workspace.restoreRevision('a', revision.id);
  assert.equal(restored.hasWorkingChanges, false);
  database.close();
  const reopened = new IndexedDBStore(factory), reloaded = createWorkspace({ store: reopened });
  assert.deepEqual((await reloaded.loadDocument('a')).doc, document('first'));
  assert.equal((await reloaded.listRevisions('a')).filter(record => record.kind === 'recovery').length, 1);
  (await reopened.ready).close();
});

test('quota failure after partial queued writes aborts the entire transaction', async () => {
  const factory = new IDBFactory(), store = new IndexedDBStore(factory), workspace = createWorkspace({ store });
  await workspace.saveDocument(document('saved'), { id: 'a' });
  await workspace.saveWorkingCopy(document('working'), { id: 'a' });
  const before = await tables(store), database = await store.ready, transaction = database.transaction.bind(database);
  database.transaction = (...args) => {
    const tx = transaction(...args), objectStore = tx.objectStore.bind(tx);
    if (args[1] === 'readwrite') tx.objectStore = name => {
      const table = objectStore(name);
      if (name === 'revisions') table.put = () => { throw new DOMException('Storage quota exceeded', 'QuotaExceededError'); };
      return table;
    };
    return tx;
  };
  await assert.rejects(workspace.saveDocument(document('changed'), { id: 'a' }), /quota/);
  assert.deepEqual(await tables(store), before);
  database.close();
});

test('opening the local library only opens its current native database', async () => {
  const factory = new IDBFactory(), open = factory.open.bind(factory), opened = [];
  factory.open = (...args) => { opened.push(args[0]); return open(...args); };
  const store = new IndexedDBStore(factory), workspace = createWorkspace({ store });
  await workspace.listDocuments();
  assert.deepEqual(opened, ['gluffy-workspace-native-v1']);
  assert.deepEqual([...((await store.ready).objectStoreNames)], ['documents', 'drafts', 'revisions']);
  (await store.ready).close();
});

test('document deletion is atomic on abort and remains deleted after database reopen', async () => {
  const factory = new IDBFactory(), store = new IndexedDBStore(factory), workspace = createWorkspace({ store });
  await workspace.saveDocument(document('saved'), { id: 'delete' });
  await workspace.saveWorkingCopy(document('working'), { id: 'delete' });
  await workspace.saveDocument(document('untouched'), { id: 'keep' });
  const before = await tables(store), database = await store.ready, transaction = database.transaction.bind(database);
  database.transaction = (...args) => {
    const tx = transaction(...args);
    if (args[1] === 'readwrite') queueMicrotask(() => tx.abort());
    return tx;
  };
  await assert.rejects(workspace.deleteDocument('delete'), /interrupted|save locally/);
  assert.deepEqual(await tables(store), before);
  database.transaction = (...args) => {
    const tx = transaction(...args), objectStore = tx.objectStore.bind(tx);
    if (args[1] === 'readwrite') tx.objectStore = name => {
      const table = objectStore(name);
      table.put = () => { throw new DOMException('Storage quota exceeded', 'QuotaExceededError'); };
      return table;
    };
    return tx;
  };
  await workspace.deleteDocument('delete');
  database.close();
  const reopened = new IndexedDBStore(factory), reloaded = createWorkspace({ store: reopened });
  assert.deepEqual((await reloaded.listDocuments()).map(record => record.id), ['keep']);
  assert.deepEqual(await reloaded.listRevisions('delete'), []);
  assert.deepEqual((await reloaded.loadDocument('keep')).doc, document('untouched'));
  (await reopened.ready).close();
});
