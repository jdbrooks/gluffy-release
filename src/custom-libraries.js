import { validImageDataURL } from './libraries.js';

const DATABASE = 'gluffy-custom-libraries-v1';
const MAX_BYTES = 24 * 1024 * 1024;
const copy = value => value == null ? value : structuredClone(value);
const identifier = () => globalThis.crypto.randomUUID();
const error = (message, code) => Object.assign(new Error(message), { code });
const conflict = () => error('This library changed in another tab. Reload it before saving your changes.', 'LIBRARY_CONFLICT');
function storageError(cause) {
  if (['LIBRARY_CONFLICT', 'LIBRARY_QUOTA', 'LIBRARY_STORAGE'].includes(cause?.code)) return cause;
  return error(cause?.name === 'QuotaExceededError'
    ? 'Local storage is full. Export your library to keep a copy, then free browser storage and try again.'
    : 'Could not save the library locally. Keep this tab open and export a copy before trying again.',
  cause?.name === 'QuotaExceededError' ? 'LIBRARY_QUOTA' : 'LIBRARY_STORAGE');
}
function idOf(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,119}$/.test(value)) throw new Error('Invalid library or image ID.');
  return value;
}
function nameOf(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 120 || /[\u0000-\u001f\u007f]/.test(value)) throw new Error('Enter a name of 1 to 120 characters.');
  return value.trim();
}
function revisionOf(value) {
  if (!Number.isSafeInteger(value) || value < 1 || value >= Number.MAX_SAFE_INTEGER) throw conflict();
  return value;
}
function sizeOf(value) {
  if (new TextEncoder().encode(JSON.stringify(value)).length > MAX_BYTES) throw new Error('A library must be 24 MB or less.');
}
function contentOf(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Choose a valid library.');
  const name = nameOf(value.name);
  if (!Array.isArray(value.assets) || value.assets.length > 50) throw new Error('A library can contain at most 50 images.');
  const ids = new Set();
  let totalDataLength = 0;
  const assets = value.assets.map(asset => {
    if (!asset || typeof asset !== 'object' || Array.isArray(asset)) throw new Error('Invalid library image.');
    const id = idOf(asset.id);
    if (ids.has(id)) throw new Error('Library images must have unique IDs.');
    ids.add(id);
    if (!Number.isFinite(asset.width) || asset.width < 1 || asset.width > 20000 || !Number.isFinite(asset.height) || asset.height < 1 || asset.height > 20000) throw new Error('Image dimensions must be between 1 and 20000.');
    totalDataLength += typeof asset.data === 'string' ? asset.data.length : 0;
    if (totalDataLength > MAX_BYTES) throw new Error('A library must be 24 MB or less.');
    if (!validImageDataURL(asset.data, { requireDimensions: true })) throw new Error('Library images must be safe embedded PNG, JPG, GIF, WebP or SVG images.');
    return { id, name: nameOf(asset.name), data: asset.data, width: asset.width, height: asset.height };
  });
  const result = { name, assets };
  sizeOf(result);
  return result;
}
function recordOf(value) {
  if (!value || typeof value.trashed !== 'boolean' || typeof value.createdAt !== 'string' || typeof value.updatedAt !== 'string') throw new Error('Invalid saved library.');
  const result = { id: idOf(value.id), ...contentOf(value), revision: revisionOf(value.revision), trashed: value.trashed, createdAt: value.createdAt, updatedAt: value.updatedAt };
  sizeOf(result);
  return result;
}
function checkRevision(previous, expectedRevision) {
  if (expectedRevision == null ? previous != null : !previous || previous.revision !== expectedRevision) throw conflict();
}

/** Export a validated draft without depending on local storage availability. */
export function serializeLibraryDraft(input) {
  const content = contentOf(input);
  const id = input.id === undefined ? identifier() : idOf(input.id);
  const value = { format: 'gluffy-library', version: 1, library: { id, ...content } };
  sizeOf(value);
  return JSON.stringify(value);
}

export class MemoryLibraryStore {
  constructor() { this.records = new Map(); }
  async all() { return [...this.records.values()].map(copy); }
  async get(id) { return copy(this.records.get(id)); }
  async save(record, expectedRevision) {
    // Snapshot and compare before touching state. No await can split this operation.
    const prepared = copy(record);
    checkRevision(this.records.get(prepared.id), expectedRevision);
    this.records.set(prepared.id, prepared);
  }
}

export class IndexedDBLibraryStore {
  constructor(factory = globalThis.indexedDB) {
    this.ready = new Promise((resolve, reject) => {
      const request = factory.open(DATABASE, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains('libraries')) request.result.createObjectStore('libraries', { keyPath: 'id' });
      };
      request.onsuccess = () => {
        const database = request.result;
        database.onversionchange = () => database.close();
        resolve(database);
      };
      request.onerror = () => reject(storageError(request.error));
      request.onblocked = () => reject(new Error('Close other Gluffy tabs to open local library storage.'));
    });
    // An unavailable database must not cause an unhandled rejection before first use.
    this.ready.catch(() => {});
  }
  async read(id, all = false) {
    const database = await this.ready;
    return new Promise((resolve, reject) => {
      const transaction = database.transaction('libraries', 'readonly');
      const request = all ? transaction.objectStore('libraries').getAll() : transaction.objectStore('libraries').get(id);
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = transaction.onerror = () => reject(storageError(transaction.error || request.error));
    });
  }
  all() { return this.read(undefined, true); }
  get(id) { return this.read(id); }
  async save(record, expectedRevision) {
    const prepared = copy(record), database = await this.ready;
    return new Promise((resolve, reject) => {
      const transaction = database.transaction('libraries', 'readwrite');
      let failure;
      transaction.oncomplete = () => resolve();
      transaction.onabort = transaction.onerror = () => reject(failure || storageError(transaction.error));
      const table = transaction.objectStore('libraries');
      const request = table.get(prepared.id);
      request.onsuccess = () => {
        try {
          // The read and conditional write share an exclusive transaction, including across tabs.
          checkRevision(request.result, expectedRevision);
          const put = table.put(prepared);
          put.onerror = () => { failure = storageError(put.error); };
        } catch (cause) { failure = cause.code === 'LIBRARY_CONFLICT' ? cause : storageError(cause); transaction.abort(); }
      };
    });
  }
}

export function createCustomLibraries({ store = new MemoryLibraryStore(), makeId = identifier, now = () => new Date().toISOString() } = {}) {
  let queue = Promise.resolve();
  const write = operation => {
    const pending = queue.then(operation);
    queue = pending.catch(() => {});
    return pending;
  };
  const persist = async (record, revision) => {
    sizeOf(record);
    try { await store.save(record, revision); } catch (cause) { throw storageError(cause); }
    return copy(record);
  };
  const existing = async id => {
    const record = await store.get(idOf(id));
    if (!record) throw new Error('That local library no longer exists.');
    return recordOf(record);
  };
  const changeTrash = (id, revision, trashed) => {
    idOf(id); revisionOf(revision);
    return write(async () => {
      const previous = await existing(id);
      checkRevision(previous, revision);
      return persist({ ...previous, trashed, revision: revisionOf(revision + 1), updatedAt: now() }, revision);
    });
  };
  const create = (content, sourceId) => write(async () => {
    const id = idOf(makeId()), timestamp = now();
    if (id === sourceId) throw new Error('Could not create an independent library ID. Try importing again.');
    return persist({ id, ...content, revision: 1, trashed: false, createdAt: timestamp, updatedAt: timestamp }, null);
  });
  const api = {
    async list({ includeTrash = false } = {}) {
      await queue;
      return (await store.all()).map(recordOf).filter(record => includeTrash || !record.trashed)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id));
    },
    async load(id) { await queue; return existing(id); },
    async save(input) {
      // Validate and snapshot caller-owned values before yielding to queued work.
      const content = contentOf(input), suppliedId = input.id, revision = input.revision;
      if (suppliedId !== undefined) { idOf(suppliedId); revisionOf(revision); }
      else if (revision !== undefined) throw conflict();
      if (suppliedId === undefined) return create(content);
      return write(async () => {
        const id = suppliedId;
        const previous = suppliedId === undefined ? undefined : await existing(id);
        if (previous) {
          checkRevision(previous, revision);
          if (previous.trashed) throw new Error('Restore this library from trash before editing it.');
        }
        const timestamp = now();
        return persist({ id, ...content, revision: previous ? revisionOf(revision + 1) : 1, trashed: false, createdAt: previous?.createdAt || timestamp, updatedAt: timestamp }, previous ? revision : null);
      });
    },
    async trash(id, revision) { return changeTrash(id, revision, true); },
    async restore(id, revision) { return changeTrash(id, revision, false); },
    async exportLibrary(id) {
      const record = await api.load(id);
      return serializeLibraryDraft(record);
    },
    async importLibrary(text) {
      if (typeof text !== 'string' || text.length > MAX_BYTES || new TextEncoder().encode(text).length > MAX_BYTES) throw new Error('Choose a library JSON file of 24 MB or less.');
      let value;
      try { value = JSON.parse(text); } catch { throw new Error('Choose a valid .gluffy-library.json file.'); }
      if (value?.format !== 'gluffy-library' || value.version !== 1) throw new Error('Unsupported library file format or version.');
      const content = contentOf(value.library);
      idOf(value.library.id);
      const oldIds = new Set(content.assets.map(asset => asset.id));
      content.assets = content.assets.map(asset => {
        const id = idOf(makeId());
        if (oldIds.has(id)) throw new Error('Could not create independent image IDs. Try importing again.');
        return { ...asset, id };
      });
      // save validates regenerated IDs and uses atomic create-only storage semantics.
      return create(contentOf(content), value.library.id);
    },
  };
  return api;
}

export const librariesPersistent = typeof globalThis.indexedDB !== 'undefined';
export const customLibraries = createCustomLibraries({ store: librariesPersistent ? new IndexedDBLibraryStore() : new MemoryLibraryStore() });
export default customLibraries;
