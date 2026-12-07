import { parseGluffy, serializeGluffy } from './native-file.js';
import { containsSourceReferences } from './native-identifiers.js';

const DATABASE = 'gluffy-workspace-native-v1';
const STORES = ['documents', 'drafts', 'revisions'];
const copy = value => value == null ? value : structuredClone(value);
const identifier = () => globalThis.crypto?.randomUUID?.() || `gluffy-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const nameOf = (value, fallback = 'Untitled diagram') => String(value || fallback).trim().slice(0, 160) || fallback;

export class MemoryStore {
  constructor() { this.tables = Object.fromEntries(STORES.map(name => [name, new Map()])); }
  async all(table) { return [...this.tables[table].values()].map(copy); }
  async get(table, id) { return copy(this.tables[table].get(id)); }
  async batch(changes) {
    // Validate/copy the complete batch before mutating storage.
    const prepared = changes.map(change => ({ ...change, value: copy(change.value) }));
    for (const change of prepared) if (!this.tables[change.table]) throw new Error('Unknown workspace table.');
    for (const change of prepared) {
      if (change.delete) this.tables[change.table].delete(change.id);
      else this.tables[change.table].set(change.value.id, change.value);
    }
  }
}

export class IndexedDBStore {
  constructor(factory = globalThis.indexedDB) {
    this.factory = factory;
    this.ready = new Promise((resolve, reject) => {
      const request = factory.open(DATABASE, 1);
      request.onupgradeneeded = () => { for (const name of STORES) if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name, { keyPath: 'id' }); };
      request.onsuccess = () => { request.result.onversionchange = () => request.result.close(); resolve(request.result); };
      request.onerror = () => reject(new Error('Local workspace storage is unavailable. Download your diagram to keep a copy.'));
      request.onblocked = () => reject(new Error('Close other Gluffy tabs to finish updating local storage.'));
    });
  }
  async read(table, id, all = false) {
    const database = await this.ready;
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(table, 'readonly');
      const request = all ? transaction.objectStore(table).getAll() : transaction.objectStore(table).get(id);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  all(table) { return this.read(table, undefined, true); }
  get(table, id) { return this.read(table, id); }
  async batch(changes) {
    if (!changes.length) return;
    const database = await this.ready;
    return new Promise((resolve, reject) => {
      const transaction = database.transaction([...new Set(changes.map(change => change.table))], 'readwrite');
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(new Error('Could not save locally. Storage may be full; download a file copy.'));
      transaction.onabort = () => reject(new Error('Local save was interrupted. Download a file copy.'));
      try {
        for (const change of changes) {
          const table = transaction.objectStore(change.table);
          if (change.delete) table.delete(change.id); else table.put(change.value);
        }
      } catch (error) { transaction.abort(); reject(error); }
    });
  }
}

export function createWorkspace({ store = new MemoryStore(), now = () => new Date().toISOString(), makeId = identifier } = {}) {
  // Snapshot at invocation and serialize writes so recovery writes cannot overtake a save.
  let queue = Promise.resolve();
  const deletedIds = new Set();
  const requireLive = id => { if (deletedIds.has(id)) throw new Error('That local diagram was deleted. Open a file copy to keep editing.'); };
  const write = operation => {
    const task = queue.then(operation);
    queue = task.catch(() => {});
    return task;
  };
  const summary = record => {
    const { json, folder, trashed, ...metadata } = record;
    return copy(metadata);
  };
  const newest = records => records.reverse().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const equivalent = (a, b) => !!a && !!b && a.json === b.json && a.name === b.name;
  const revisionsFor = async id => (await store.all('revisions')).filter(record => record.documentId === id);
  const describe = (saved, working, revisions) => {
    const record = working || saved;
    if (!record) throw new Error('That local diagram no longer exists.');
    return { ...summary(record), createdAt: saved?.createdAt || record.createdAt,
      hasSavedVersion: !!saved, hasWorkingChanges: !!working && !equivalent(saved, working),
      revisionCount: revisions.length, savedAt: saved?.savedAt || saved?.updatedAt || null, previousTrash: saved?.trashed === true || working?.trashed === true };
  };
  const load = async id => {
    const saved = await store.get('documents', id), working = await store.get('drafts', id);
    return { ...describe(saved, working, await revisionsFor(id)), doc: parseGluffy((working || saved).json) };
  };
  const revision = (id, record, timestamp, kind = 'saved') => ({
    id: makeId(), documentId: id, name: record.name, json: record.json,
    createdAt: timestamp, updatedAt: timestamp, kind,
  });
  const checkpoint = async (json, { id = makeId(), name, fallback } = {}) => {
    requireLive(id);
    const previous = await store.get('documents', id), working = await store.get('drafts', id), timestamp = now();
    const revisions = await revisionsFor(id);
    const record = { id, name: nameOf(name, working?.name || previous?.name || fallback), json,
      createdAt: previous?.createdAt || working?.createdAt || timestamp, updatedAt: timestamp, savedAt: timestamp };
    const currentRevision = revisions.find(item => item.id === previous?.revisionId) || revisions.find(item => equivalent(item, previous));
    const needsCheckpoint = !equivalent(previous, record) || !equivalent(currentRevision, record);
    if (!needsCheckpoint) {
      record.savedAt = previous.savedAt || previous.updatedAt;
      record.updatedAt = previous.updatedAt;
    }
    const changes = [{ table: 'documents', value: record }, { table: 'drafts', id, delete: true }];
    // Every overwritten state remains recoverable, even when a delayed save captured older content.
    if (previous && !equivalent(previous, record) && !revisions.some(item => equivalent(item, previous))) {
      changes.push({ table: 'revisions', value: revision(id, previous, timestamp) });
    }
    if (working && !equivalent(working, previous) && !equivalent(working, record) && !revisions.some(item => equivalent(item, working))) {
      changes.push({ table: 'revisions', value: revision(id, working, timestamp, 'recovery') });
    }
    if (needsCheckpoint) {
      const savedRevision = revision(id, record, timestamp);
      changes.push({ table: 'revisions', value: savedRevision });
      record.revisionId = savedRevision.id;
    } else record.revisionId = currentRevision.id;
    await store.batch(changes);
    return describe(record, null, [...revisions, ...changes.filter(change => change.table === 'revisions').map(change => change.value)]);
  };
  const api = {
    async listDocuments() {
      await queue;
      const saved = new Map((await store.all('documents')).map(record => [record.id, record]));
      const working = new Map((await store.all('drafts')).map(record => [record.id, record]));
      const revisions = await store.all('revisions');
      return newest([...new Set([...saved.keys(), ...working.keys()])].map(id => describe(saved.get(id), working.get(id), revisions.filter(record => record.documentId === id))));
    },
    async loadDocument(id) { await queue; return load(id); },
    saveDocument(doc, options = {}) {
      const json = serializeGluffy(doc), captured = { ...options, fallback: doc.metadata?.title };
      return write(() => checkpoint(json, captured));
    },
    saveWorkingCopy(doc, { id = makeId(), name } = {}) {
      const json = serializeGluffy(doc), fallback = doc.metadata?.title;
      return write(async () => {
        requireLive(id);
        const saved = await store.get('documents', id), previous = await store.get('drafts', id), timestamp = now();
        const record = { id, name: nameOf(name, previous?.name || saved?.name || fallback), json,
          createdAt: previous?.createdAt || saved?.createdAt || timestamp, updatedAt: timestamp, ...(previous?.trashed === true ? { trashed: true } : {}) };
        if (equivalent(previous, record)) return describe(saved, previous, await revisionsFor(id));
        if (equivalent(saved, record)) {
          // Undo back to the saved state must remove stale recovery content, while
          // an already-current document needs no write (including when storage is full).
          if (previous) await store.batch([{ table: 'drafts', id, delete: true }]);
          return describe(saved, null, await revisionsFor(id));
        }
        await store.batch([{ table: 'drafts', value: record }]);
        return describe(saved, record, await revisionsFor(id));
      });
    },
    deleteDocument(id) {
      return write(async () => {
        const saved = await store.get('documents', id), working = await store.get('drafts', id);
        if (!saved && !working) throw new Error('That local diagram no longer exists.');
        const revisions = await revisionsFor(id);
        // One transaction removes exactly this document, its working copy and its history.
        // No checkpoint/copy is written, so deletion can also free a full storage quota.
        await store.batch([
          { table: 'documents', id, delete: true }, { table: 'drafts', id, delete: true },
          ...revisions.map(record => ({ table: 'revisions', id: record.id, delete: true })),
        ]);
        // Reject delayed saves already captured by this editor instead of resurrecting it.
        deletedIds.add(id);
      });
    },
    renameDocument(id, name) {
      const captured = nameOf(name);
      return write(async () => {
        const saved = await store.get('documents', id), working = await store.get('drafts', id);
        if (!saved && !working) throw new Error('That local diagram no longer exists.');
        const changes = [], timestamp = now();
        for (const [table, record] of [['documents', saved], ['drafts', working]]) if (record) {
          record.name = captured; record.updatedAt = timestamp;
          changes.push({ table, value: record });
        }
        await store.batch(changes);
        return describe(saved, working, await revisionsFor(id));
      });
    },
    duplicateDocument(id, name) {
      return write(async () => {
        const record = await load(id);
        return checkpoint(serializeGluffy(record.doc), { name: name || `${record.name} copy` });
      });
    },
    async listRevisions(id) {
      await queue;
      const saved = await store.get('documents', id), revisions = newest(await revisionsFor(id));
      const current = revisions.find(record => record.id === saved?.revisionId) || revisions.find(record => equivalent(record, saved));
      return revisions.map(record => ({ ...summary(record), isCurrent: record.id === current?.id }));
    },
    async loadRevision(id, revisionId) {
      await queue;
      const record = await store.get('revisions', revisionId);
      if (!record || record.documentId !== id) throw new Error('That revision does not belong to this diagram.');
      return { ...summary(record), doc: parseGluffy(record.json) };
    },
    restoreRevision(id, revisionId) {
      return write(async () => {
        const target = await store.get('revisions', revisionId);
        if (!target || target.documentId !== id) throw new Error('That revision does not belong to this diagram.');
        parseGluffy(target.json);
        const saved = await store.get('documents', id), working = await store.get('drafts', id), revisions = await revisionsFor(id), timestamp = now();
        if (!saved && !working) throw new Error('That local diagram no longer exists.');
        const record = { id, name: (working || saved).name, json: target.json, createdAt: saved?.createdAt || working.createdAt, updatedAt: timestamp, savedAt: timestamp };
        const changes = [{ table: 'documents', value: record }, { table: 'drafts', id, delete: true }];
        if (saved && !revisions.some(item => equivalent(item, saved))) changes.push({ table: 'revisions', value: revision(id, saved, timestamp) });
        if (working && !equivalent(working, saved) && !equivalent(working, record) && !revisions.some(item => equivalent(item, working))) changes.push({ table: 'revisions', value: revision(id, working, timestamp, 'recovery') });
        changes.push({ table: 'revisions', value: revision(id, record, timestamp, 'restore') });
        record.revisionId = changes.at(-1).value.id;
        await store.batch(changes);
        return { ...describe(record, null, [...revisions, ...changes.filter(change => change.table === 'revisions').map(change => change.value)]), doc: parseGluffy(record.json) };
      });
    },
    async exportWorkspace() {
      await queue;
      const tables = {};
      try {
        for (const table of STORES) tables[table] = (await store.all(table)).map(record => ({ ...record, json: serializeGluffy(parseGluffy(record.json)) }));
      } catch (error) {
        throw new Error(`Could not create a native workspace backup: ${error.message} Your original local records are unchanged.`);
      }
      return JSON.stringify({ format: 'gluffy-workspace', version: 2, exportedAt: now(), ...tables, sourceReferencesPreserved: containsSourceReferences(tables) }, null, 2);
    },
    async importWorkspace(text) {
      if (typeof text !== 'string' || text.length > 100 * 1024 * 1024) throw new Error('Workspace backup exceeds the 100 MB import limit.');
      let backup;
      try { backup = JSON.parse(text); } catch { throw new Error('This is not a valid workspace backup.'); }
      if (backup?.format !== 'gluffy-workspace' || backup.version !== 2 || !STORES.every(table => Array.isArray(backup[table]))) throw new Error('Unsupported workspace backup.');
      if (STORES.reduce((count, table) => count + backup[table].length, 0) > 10000) throw new Error('Backup contains too many records.');
      const ids = new Map(), revisionIds = new Map(), changes = [], timestamp = now();
      const safeTimestamp = value => {
        if (value == null) return timestamp;
        if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) throw new Error('Backup contains an invalid revision date.');
        return new Date(value).toISOString();
      };
      for (const table of ['documents', 'drafts']) {
        const seen = new Set();
        for (const source of backup[table]) {
          if (!source || typeof source.json !== 'string' || typeof source.id !== 'string' || !source.id || seen.has(source.id)) throw new Error('Backup contains an invalid or duplicate diagram.');
          seen.add(source.id);
          const json = serializeGluffy(parseGluffy(source.json)), id = ids.get(source.id) || makeId(); ids.set(source.id, id);
          changes.push({ table, value: { id, name: nameOf(source.name), json, createdAt: safeTimestamp(source.createdAt), updatedAt: safeTimestamp(source.updatedAt), ...(source.savedAt ? { savedAt: safeTimestamp(source.savedAt) } : {}), ...(source.trashed === true ? { trashed: true } : {}) } });
        }
      }
      const seen = new Set();
      for (const source of backup.revisions) {
        if (!source || typeof source.id !== 'string' || seen.has(source.id) || typeof source.json !== 'string' || !ids.has(source.documentId)) throw new Error('Backup contains an invalid or orphaned revision.');
        seen.add(source.id);
        const json = serializeGluffy(parseGluffy(source.json)), revisionId = makeId();
        revisionIds.set(source.id, revisionId);
        changes.push({ table: 'revisions', value: { id: revisionId, documentId: ids.get(source.documentId), name: nameOf(source.name), json, createdAt: safeTimestamp(source.createdAt), updatedAt: safeTimestamp(source.updatedAt), kind: ['saved', 'restore', 'recovery'].includes(source.kind) ? source.kind : 'saved' } });
      }
      for (const source of backup.documents) {
        const saved = changes.find(change => change.table === 'documents' && change.value.id === ids.get(source.id)).value;
        const matching = backup.revisions.find(record => record.id === source.revisionId && record.documentId === source.id && record.json === source.json);
        if (matching) saved.revisionId = revisionIds.get(matching.id);
      }
      await write(() => store.batch(changes));
      return { documents: backup.documents.length, workingCopies: backup.drafts.length, revisions: backup.revisions.length };
    },
  };
  return api;
}

export const workspacePersistent = typeof indexedDB !== 'undefined';
export const workspace = createWorkspace({ store: workspacePersistent ? new IndexedDBStore() : new MemoryStore() });
export const listDocuments = () => workspace.listDocuments();
export const saveDocument = (doc, options) => workspace.saveDocument(doc, options);
export const saveWorkingCopy = (doc, options) => workspace.saveWorkingCopy(doc, options);
export const loadDocument = id => workspace.loadDocument(id);
export const deleteDocument = id => workspace.deleteDocument(id);
export const renameDocument = (id, name) => workspace.renameDocument(id, name);
export const duplicateDocument = (id, name) => workspace.duplicateDocument(id, name);
export const listRevisions = id => workspace.listRevisions(id);
export const loadRevision = (id, revisionId) => workspace.loadRevision(id, revisionId);
export const restoreRevision = (id, revisionId) => workspace.restoreRevision(id, revisionId);
export const exportWorkspace = () => workspace.exportWorkspace();
export const importWorkspace = text => workspace.importWorkspace(text);
